"""CogniPath backend (development version).

It serves the Planner API, the Tutor Agent routes, accounts + the shared student profile and a few
demo helpers, and allows the Next.js frontend to call it.

Run from the repository root:

    uvicorn backend.main:app --reload            # http://127.0.0.1:8000/docs

Set SERVICE_TOKEN to require ``X-Service-Token`` on every request (the frontend gateway sends it).
"""
from __future__ import annotations

import logging
import os

from fastapi.middleware.cors import CORSMiddleware

from agents.planner_agent.api import create_app
from backend.dashboard import router as dashboard_router

from .accounts import router as accounts_router
from .demo import router as demo_router
from .security import ServiceTokenMiddleware
from .tutor import router as tutor_router

log = logging.getLogger("cognipath.backend")


def build_app():
    app = create_app()
    app.title = "CogniPath Backend"
    token = os.environ.get("SERVICE_TOKEN") or None
    if token is None:
        log.warning("SERVICE_TOKEN is not set: the backend accepts requests without a service token (demo mode).")
    app.add_middleware(ServiceTokenMiddleware, token=token)
    origins = os.environ.get("FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    app.add_middleware(  # added last = outermost, so browser preflight requests are answered first
        CORSMiddleware,
        allow_origins=[o.strip() for o in origins if o.strip()],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(accounts_router)
    app.include_router(demo_router)
    app.include_router(tutor_router)
    app.include_router(dashboard_router)
    return app


app = build_app()
