"""Service-token check: the frontend gateway is the only caller that may talk to the agents.

The gateway (frontend/app/api/[...path]/route.ts) sends ``X-Service-Token`` and the logged-in
student's id in ``X-User-Id``. If ``SERVICE_TOKEN`` is not set, nothing is enforced (local demo).
"""

from __future__ import annotations

import hmac
from typing import Optional

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

OPEN_PATHS = {"/health", "/docs", "/redoc", "/openapi.json"}


class ServiceTokenMiddleware:
    def __init__(self, app: ASGIApp, token: Optional[str] = None):
        self.app = app
        self.token = token

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not self.token or scope["method"] == "OPTIONS" or scope["path"] in OPEN_PATHS:
            await self.app(scope, receive, send)
            return
        given = dict(scope["headers"]).get(b"x-service-token", b"").decode()
        if not hmac.compare_digest(given.encode(), self.token.encode()):
            response = JSONResponse({"detail": "Missing or wrong service token."}, status_code=401)
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)
