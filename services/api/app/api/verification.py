"""Public signup handoff. Authentication stays in the mobile PKCE client."""

from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

router = APIRouter(include_in_schema=False)
assets = Path(__file__).resolve().parents[1] / "verification"


@router.get("/auth/verified")
def verification_page(request: Request) -> FileResponse:
    # Only the browser needs the PKCE redirect parameters. Uvicorn formats
    # its access log from this scope when the response starts.
    request.scope["query_string"] = b""
    return FileResponse(
        assets / "index.html",
        headers={
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
            "X-Robots-Tag": "noindex, nofollow",
            "Content-Security-Policy": (
                "default-src 'none'; script-src 'self'; style-src 'self'; "
                "img-src 'self'; font-src 'self'; base-uri 'none'; "
                "form-action 'none'; frame-ancestors 'none'"
            ),
        },
    )
