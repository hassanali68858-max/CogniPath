import logging
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from hmac import compare_digest
from typing import Annotated, Literal
from uuid import uuid4

import httpx
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from PIL import Image
from sqlalchemy import create_engine, func, select, text, update
from sqlalchemy.exc import SQLAlchemyError

from .assessment import with_inferred_language
from .collectors.poster_precise import collect_posters_precise
from .collectors.posters import MAX_UPLOAD_BYTES, collect_posters, prepare_image
from .collectors.posters_test import collect_posters_tiled
from .db import (
    AGENT_DIR,
    Settings,
    events,
    get_preferences,
    poster_uploads,
    recommendation_runs,
    runs,
    save_preferences,
    sources,
)
from .llm import MODEL_TIMEOUT, ModelUnavailable
from .models import EventCandidate, EventCatalog, IngestionRequest, Preferences, PublishRequest, ResetRequest
from .recommendations import list_recommendations, match_posters, publish, refresh
from .service import reset_event_data

logger = logging.getLogger("uvicorn.error")
ACTIVE_RUNS = ("queued", "running")
REFRESH_JOBS = 4  # users whose recommendations can be refreshed at the same time


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = Settings()
    app.state.tokens = settings.event_user_tokens
    app.state.operator_token = settings.event_operator_token
    app.state.service_token = settings.service_token
    app.state.planner_url = settings.event_planner_url
    app.state.planner_headers = settings.planner_headers()
    app.state.engine = create_engine(settings.event_database_url, pool_pre_ping=True)
    app.state.jobs = ThreadPoolExecutor(max_workers=REFRESH_JOBS, thread_name_prefix="refresh")
    fail_interrupted_runs(app.state.engine)
    try:
        yield
    finally:
        app.state.jobs.shutdown(wait=False, cancel_futures=True)
        app.state.engine.dispose()


def fail_interrupted_runs(engine) -> None:
    """Background runs live in this process, so runs left queued or running by a previous process are dead."""
    try:
        with engine.begin() as conn:
            conn.execute(update(recommendation_runs).where(recommendation_runs.c.status.in_(ACTIVE_RUNS)).values(
                status="failed", error="Interrupted because the Event Agent restarted. Start a new run.",
                finished_at=datetime.now(timezone.utc),
            ))
    except SQLAlchemyError:
        logger.warning("Could not check recommendation runs. Run: python -m agents.event_agent.db")


app = FastAPI(title="CogniPath Event Agent", lifespan=lifespan)
bearer = HTTPBearer(auto_error=False)


def from_gateway(request: Request, user_id: str | None = None) -> bool:
    """True when the request comes from the frontend gateway: it sends the shared SERVICE_TOKEN (the same one
    the Planner and the backend use) and the logged-in student in X-User-Id. This lets every signed-up student
    use the agent without a hand-made per-user token in EVENT_USER_TOKENS. The gateway only passes a student's
    own id, so the id in the URL must equal X-User-Id."""
    expected = getattr(request.app.state, "service_token", None)
    sent = request.headers.get("x-service-token")
    who = request.headers.get("x-user-id")
    if not (expected and sent and who and compare_digest(sent.encode(), expected.get_secret_value().encode())):
        return False
    return user_id is None or who == user_id


def authorize(
    user_id: str,
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> None:
    if from_gateway(request, user_id):
        return
    expected = request.app.state.tokens.get(user_id)
    check_token(expected, credentials)


def authorize_operator(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> None:
    check_token(request.app.state.operator_token, credentials)


def token_matches(expected, credentials) -> bool:
    return bool(expected and credentials and compare_digest(
        credentials.credentials.encode(), expected.get_secret_value().encode()
    ))


def check_token(expected, credentials) -> None:
    if not token_matches(expected, credentials):
        raise HTTPException(401, "Invalid credentials", headers={"WWW-Authenticate": "Bearer"})


def authorize_catalog(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> None:
    if from_gateway(request):
        return
    tokens = request.app.state.tokens.values()
    if any(token_matches(token, credentials) for token in tokens):
        return
    check_token(request.app.state.operator_token, credentials)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/", include_in_schema=False)
def event_page():
    return FileResponse(AGENT_DIR / "events.html", media_type="text/html")


@app.post("/admin/reset", dependencies=[Depends(authorize_operator)])
def reset_database(request: Request, body: ResetRequest):
    with request.app.state.engine.begin() as conn:
        if not reset_event_data(conn):
            raise HTTPException(409, "An ingestion or catalog update is active. Try again after it finishes.")
    return {"status": "reset"}


@app.get("/events", dependencies=[Depends(authorize_catalog)])
def list_events(
    request: Request,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> EventCatalog:
    with request.app.state.engine.connect() as conn:
        total = conn.scalar(select(func.count()).select_from(events))
        rows = conn.execute(
            select(events.c.id, events.c.details, events.c.knowledge).order_by(events.c.id).limit(limit).offset(offset)
        ).mappings()
        return EventCatalog(total=total, limit=limit, offset=offset, events=[
            {"id": row["id"], "event": with_inferred_language(
                EventCandidate.model_validate(row["details"]), row["knowledge"]
            )} for row in rows
        ])


@app.get("/preferences/{user_id}", dependencies=[Depends(authorize)])
def read_preferences(user_id: str, request: Request) -> Preferences:
    with request.app.state.engine.connect() as conn:
        values = get_preferences(conn, user_id)
    if values is None:
        raise HTTPException(404, "Event preferences not found")
    return values


@app.put("/preferences/{user_id}", dependencies=[Depends(authorize)])
def update_preferences(user_id: str, values: Preferences, request: Request) -> Preferences:
    with request.app.state.engine.begin() as conn:
        save_preferences(conn, user_id, values)
    return values


@app.post("/ingestion/runs", status_code=202, dependencies=[Depends(authorize_operator)])
def queue_ingestion(request: Request, body: IngestionRequest | None = None):
    requested = set(body.source_keys) if body else set()
    with request.app.state.engine.begin() as conn:
        enabled = set(conn.scalars(select(sources.c.key).where(sources.c.enabled.is_(True))))
        if requested - enabled:
            raise HTTPException(422, "Unknown or disabled source")
        selected = sorted(requested or enabled)
        if not selected:
            raise HTTPException(409, "No enabled sources")
        run_id = uuid4().hex
        conn.execute(runs.insert().values(
            id=run_id, source_keys=selected, status="queued", results={}, limit=body.limit if body else None,
        ))
    return {"run_id": run_id, "status": "queued"}


@app.get("/ingestion/runs/{run_id}", dependencies=[Depends(authorize_operator)])
def ingestion_status(run_id: str, request: Request):
    with request.app.state.engine.connect() as conn:
        run = conn.execute(select(runs).where(runs.c.id == run_id)).mappings().one_or_none()
    if run is None:
        raise HTTPException(404, "Ingestion run not found")
    return dict(run)


@app.get("/ingestion/runs", dependencies=[Depends(authorize_operator)])
def recent_ingestion_runs(request: Request):
    with request.app.state.engine.connect() as conn:
        recent = conn.execute(select(runs).order_by(runs.c.created_at.desc()).limit(20)).mappings()
        return [dict(run) for run in recent]


def deliver_for(state, user_id: str, ids: list[str] | None = None):
    with httpx.Client(base_url=state.planner_url, headers=state.planner_headers, timeout=10) as client:
        with state.engine.begin() as conn:
            return publish(conn, client, user_id, ids)


def deliver(request: Request, user_id: str, ids: list[str] | None = None):
    try:
        return deliver_for(request.app.state, user_id, ids)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.get("/recommendations/{user_id}", dependencies=[Depends(authorize)])
def read_recommendations(user_id: str, request: Request):
    with request.app.state.engine.connect() as conn:
        return list_recommendations(conn, user_id)


@app.post("/recommendations/{user_id}/refresh", dependencies=[Depends(authorize)])
def refresh_recommendations(user_id: str, request: Request):
    """Refresh and wait for the result. For many events use POST .../runs, which returns at once."""
    try:
        with httpx.Client(timeout=MODEL_TIMEOUT) as client, request.app.state.engine.begin() as conn:
            auto_publish = refresh(conn, user_id, client, Settings())
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except ModelUnavailable as error:
        raise HTTPException(503, str(error)) from error
    delivery = deliver(request, user_id) if auto_publish else None
    return {"recommendations": read_recommendations(user_id, request), "delivery": delivery}


@app.post("/recommendations/{user_id}/runs", status_code=202, dependencies=[Depends(authorize)])
def start_recommendation_run(user_id: str, request: Request):
    """Refresh in the background and return at once. Poll GET .../runs/{run_id} until the status is succeeded or
    failed, then read GET /recommendations/{user_id}. A user has at most one active run; asking again returns it."""
    state = request.app.state
    with state.engine.begin() as conn:
        # A separate lock from the one refresh holds, so this never waits for a running refresh.
        conn.execute(text("SELECT pg_advisory_xact_lock(67140203, hashtext(:user_id))"), {"user_id": user_id})
        if get_preferences(conn, user_id) is None:
            raise HTTPException(404, "Event preferences not found")
        active = conn.execute(select(recommendation_runs.c.id, recommendation_runs.c.status).where(
            recommendation_runs.c.user_id == user_id, recommendation_runs.c.status.in_(ACTIVE_RUNS),
        ).order_by(recommendation_runs.c.created_at.desc()).limit(1)).first()
        if active:
            return {"run_id": active.id, "status": active.status}
        run_id = uuid4().hex
        conn.execute(recommendation_runs.insert().values(id=run_id, user_id=user_id, status="queued"))
    state.jobs.submit(run_refresh, state, run_id, user_id)
    return {"run_id": run_id, "status": "queued"}


@app.get("/recommendations/{user_id}/runs/{run_id}", dependencies=[Depends(authorize)])
def recommendation_run_status(user_id: str, run_id: str, request: Request):
    with request.app.state.engine.connect() as conn:
        run = conn.execute(select(recommendation_runs).where(
            recommendation_runs.c.id == run_id, recommendation_runs.c.user_id == user_id,
        )).mappings().one_or_none()
    if run is None:
        raise HTTPException(404, "Recommendation run not found")
    return dict(run)


def run_refresh(state, run_id: str, user_id: str) -> None:
    """The background job: refresh, deliver when auto_publish is on, and always record how it ended."""
    def finish(**values):
        with state.engine.begin() as conn:
            conn.execute(update(recommendation_runs).where(recommendation_runs.c.id == run_id).values(**values))

    try:
        finish(status="running")
        with httpx.Client(timeout=MODEL_TIMEOUT) as client, state.engine.begin() as conn:
            auto_publish = refresh(conn, user_id, client, Settings())
        delivery = deliver_for(state, user_id) if auto_publish else None
        with state.engine.connect() as conn:
            saved = list_recommendations(conn, user_id)
        finish(status="succeeded", finished_at=datetime.now(timezone.utc), result=jsonable_encoder({
            "recommendations": len(saved),
            "recommended": sum(row["decision"] == "recommend" for row in saved),
            "delivery": delivery,
        }))
    except Exception as error:  # a background job has no caller to raise to, so record every failure
        known = isinstance(error, (LookupError, ModelUnavailable))
        if not known:
            logger.exception("Recommendation run %s for user %s failed", run_id, user_id)
        try:
            finish(status="failed", finished_at=datetime.now(timezone.utc),
                   error=str(error) if known else "The run failed. See the Event Agent log for details.")
        except SQLAlchemyError:
            logger.exception("Could not record the failure of recommendation run %s", run_id)


@app.post("/recommendations/{user_id}/publish", dependencies=[Depends(authorize)])
def publish_recommendations(user_id: str, request: Request, body: PublishRequest | None = None):
    return deliver(request, user_id, body.recommendation_ids if body else None)


@app.post("/poster-analysis/{user_id}", dependencies=[Depends(authorize)])
def analyze_poster(
    user_id: str,
    request: Request,
    image: Annotated[UploadFile, File()],
    share_events: Annotated[bool, Form()] = False,
    mode: Annotated[Literal["quick", "precise", "slow"], Form(
        description="quick: one request for the whole photo. precise (experimental): find each poster, then read "
                    "every poster on its own at full resolution, all in parallel, with a whole-board check. slow: 3x3 "
                    "tiles one at a time, spaced out for free-tier rate limits (about 10 minutes).",
    )] = "quick",
):
    started = time.monotonic()
    engine = request.app.state.engine
    settings = Settings()
    key = settings.poster_agent_key or settings.llm_api_key
    if not key:
        raise HTTPException(503, "Set POSTER_AGENT_KEY in the Event Agent .env")
    with engine.connect() as conn:
        if get_preferences(conn, user_id) is None:
            raise HTTPException(404, "Event preferences not found")
    data = image.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Image must be at most 10 MB")
    try:
        prepared = prepare_image(data)
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        raise HTTPException(422, "Use a valid JPEG, PNG, or WebP image of at most 30 megapixels") from error

    upload_id = uuid4().hex
    with engine.begin() as conn:
        conn.execute(poster_uploads.insert().values(id=upload_id, user_id=user_id, share_events=share_events))
    tiles = None
    model = settings.poster_agent_model or settings.event_vision_model
    try:
        with httpx.Client(timeout=MODEL_TIMEOUT) as client:
            if mode == "precise":
                candidates, tiles = collect_posters_precise(
                    client, data, key.get_secret_value(), model, settings.poster_agent_base_url,
                    settings.poster_agent_max_output_tokens,
                )
            elif mode == "slow":
                candidates, tiles = collect_posters_tiled(
                    client, prepared, key.get_secret_value(), model, settings.poster_agent_base_url,
                    settings.poster_agent_max_output_tokens, settings.poster_tile_wait_seconds,
                )
                if not any(tile["status"] == "ok" for tile in tiles):
                    raise HTTPException(502, f"Every tile failed. First error: {tiles[0]['error']}")
            else:
                candidates = collect_posters(
                    client, prepared, key.get_secret_value(), model, settings.poster_agent_base_url,
                    settings.poster_agent_max_output_tokens,
                )
    except httpx.TimeoutException as error:
        raise HTTPException(504, "Poster analysis timed out. Please retry.") from error
    except ModelUnavailable as error:
        raise HTTPException(502, f"The vision provider could not analyze this image: {error}") from error
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(502, "The vision provider could not analyze this image") from error
    read_at = time.monotonic()
    try:
        with httpx.Client(timeout=MODEL_TIMEOUT) as client, engine.begin() as conn:
            matched, shared, auto_publish, extracted = match_posters(
                conn, user_id, candidates, share_events, client, settings,
            )
        logger.info("[poster] %s read %d events in %.1fs, matched them in %.1fs", mode, len(candidates),
                    read_at - started, time.monotonic() - read_at)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except ModelUnavailable as error:
        raise HTTPException(503, str(error)) from error
    delivery = deliver(request, user_id, sorted(matched)) if auto_publish and matched else None
    results = read_recommendations(user_id, request)
    return {
        "upload_id": upload_id,
        "mode": mode,
        "tiles": tiles,
        "extracted_count": len(candidates),
        "shared_count": shared,
        "events": extracted,
        "recommendations": [row for row in results if row["id"] in matched],
        "delivery": delivery,
    }
