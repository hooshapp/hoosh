"""Public Play links. No login, cookies, analytics or account lookups."""

import json
from html import escape
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, JSONResponse

router = APIRouter(include_in_schema=False)
policy = json.loads((Path(__file__).resolve().parents[1] / "privacy.json").read_text())
headers = {
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; "
    "base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
}


def _page(title: str, body: str) -> HTMLResponse:
    return HTMLResponse(
        f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hoosh · {title}</title><style>
body{{margin:0;background:#fff1dd;color:#3d2800;font:1.05rem/1.6 system-ui,sans-serif}}
main{{max-width:40rem;margin:auto;padding:4vh 1.25rem 10vh;overflow-wrap:anywhere}}
h1,h2{{line-height:1.2}} h2{{margin-top:2rem;font-size:1.3rem}}p{{white-space:pre-line}}
a{{color:#124e41}}a:focus{{outline:3px solid currentColor}}
</style></head><body><main><strong>Hoosh</strong><h1>{title}</h1>{body}
<footer><a href="/privacy">Privacy Policy</a> ·
<a href="/delete-account">Delete your account</a></footer></main></body></html>""",
        headers=headers,
    )


@router.get("/privacy", response_class=HTMLResponse)
def privacy():
    blocks = []
    for kind, text in policy:
        tag = "h2" if kind == "h2" else "p"
        blocks.append(f"<{tag}>{escape(text)}</{tag}>")
    return _page("Privacy Policy", "".join(blocks))


@router.get("/.well-known/assetlinks.json")
def asset_links(request: Request):
    settings = getattr(request.app.state, "settings", None)
    package = getattr(settings, "android_app_link_package", None)
    digest = getattr(settings, "android_app_link_sha256", None)
    if (
        not package
        or not digest
        or package.endswith((".dev", ".rehearsal"))
        or package.startswith("com.example.")
    ):
        return JSONResponse([], headers=headers)
    return JSONResponse(
        [
            {
                "relation": ["delegate_permission/common.handle_all_urls"],
                "target": {
                    "namespace": "android_app",
                    "package_name": package,
                    "sha256_cert_fingerprints": [digest.upper()],
                },
            }
        ],
        headers=headers,
    )


@router.get("/auth/callback", response_class=HTMLResponse)
def browser_fallback(request: Request):
    # The app consumes verified links directly. Never reflect a code or redirect to a custom scheme.
    request.scope["query_string"] = b""
    return _page(
        "Return to Hoosh",
        """<p>This browser did not open the app.
Open the link on the phone where you started. In Android Settings, select Apps,
Hoosh, then Open by default and allow supported links. Request a fresh link or
start sign-in again in Hoosh. Do not share this link or its code.</p>""",
    )
