import os
import re
from typing import Literal

from fastapi import APIRouter, Response

from app.schemas.errors import WireModel

router = APIRouter(tags=["health"])


class HealthResponse(WireModel):
    status: Literal["ok"]
    service: Literal["disconnect-api"]


@router.get("/healthz", response_model=HealthResponse, operation_id="get_process_health")
def health(response: Response) -> HealthResponse:
    """Process liveness only; does not assert database or native protection readiness."""
    revision = os.getenv("RENDER_GIT_COMMIT", "")
    if re.fullmatch("[0-9a-f]{40}", revision):
        response.headers["X-Hoosh-Revision"] = revision
    return HealthResponse(status="ok", service="disconnect-api")
