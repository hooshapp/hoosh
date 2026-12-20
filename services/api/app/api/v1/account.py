"""Permanent self-service deletion. Auth owns the transaction and its FK cascades."""

import asyncio
from html import escape
from typing import Annotated, Literal
from urllib.parse import quote

import httpx2
import jwt
from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse
from pydantic import Field, StrictBool

from app.api.v1.dependencies import verified_identity
from app.core.config import Settings
from app.core.errors import ApiError
from app.core.identity import VerifiedIdentity
from app.schemas.errors import ErrorCode, ErrorEnvelope, WireModel

router = APIRouter(tags=["account"])


class DeleteAccount(WireModel):
    confirmation: Literal["DELETE"]
    apple_authorization_code: str | None = Field(
        default=None, min_length=1, max_length=2048, repr=False, pattern=r"^[!-~]+$"
    )


class AccountDeleted(WireModel):
    deleted: Literal[True]
    apple_manual_revocation: StrictBool


def _client():
    return httpx2.AsyncClient(timeout=5, follow_redirects=False, trust_env=False)


def _object(response: httpx2.Response) -> dict:
    if response.status_code != 200:
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
    result = response.json()
    if not isinstance(result, dict):
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
    return result


async def _revoke_apple(client: httpx2.AsyncClient, config: Settings, code: str, subject: str):
    """Exchange a fresh native grant, verify the linked identity, then revoke it."""
    if not config.apple_client_id or not config.apple_client_secret:
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
    credentials = {
        "client_id": config.apple_client_id,
        "client_secret": config.apple_client_secret.get_secret_value(),
    }
    tokens = _object(
        await client.post(
            "https://appleid.apple.com/auth/token",
            data={**credentials, "code": code, "grant_type": "authorization_code"},
        )
    )
    token = tokens.get("refresh_token")
    if not isinstance(token, str) or not token or not isinstance(tokens.get("id_token"), str):
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
    keys = _object(await client.get("https://appleid.apple.com/auth/keys"))
    kid = jwt.get_unverified_header(tokens["id_token"]).get("kid")
    key = next((k for k in keys.get("keys", []) if k.get("kid") == kid), None)
    if not kid or not key or key.get("kty") != "RSA":
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
    claims = jwt.decode(
        tokens["id_token"],
        jwt.PyJWK.from_dict(key).key,
        algorithms=["RS256"],
        issuer="https://appleid.apple.com",
        audience=config.apple_client_id,
        options={"require": ["exp", "iat", "sub"]},
    )
    if claims["sub"] != subject:
        raise ApiError(ErrorCode.FORBIDDEN)
    revoked = await client.post(
        "https://appleid.apple.com/auth/revoke",
        data={**credentials, "token": token, "token_type_hint": "refresh_token"},
    )
    if revoked.status_code != 200:
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)


@router.delete(
    "/v1/account",
    operation_id="delete_own_account",
    summary="Permanently delete the signed-in Hoosh account and its data",
    responses={
        status: {"model": ErrorEnvelope, "description": description}
        for status, description in {
            401: "Sign in again",
            403: "Identity mismatch",
            413: "Request too large",
            422: "Invalid confirmation",
            503: "Deletion could not be confirmed",
        }.items()
    },
)
async def delete_account(
    request: Request,
    body: DeleteAccount,
    identity: Annotated[VerifiedIdentity, Depends(verified_identity)],
) -> AccountDeleted:
    config: Settings | None = getattr(request.app.state, "settings", None)
    if not config or not config.supabase_jwt_issuer or not config.supabase_deletion_secret:
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
    if request.query_params:
        raise ApiError(ErrorCode.FORBIDDEN)
    origin = config.supabase_jwt_issuer
    admin = {"apikey": config.supabase_deletion_secret.get_secret_value()}
    owner = str(identity.user_id)
    try:
        async with asyncio.timeout(12), _client() as client:
            # Check with Auth too. A locally valid JWT can outlive its session.
            response = await client.get(
                f"{origin}/user",
                headers={**admin, "Authorization": request.headers["authorization"]},
            )
            if response.status_code in (401, 403):
                raise ApiError(ErrorCode.INVALID_TOKEN)
            user = _object(response)
            if user.get("id") != owner or user.get("is_anonymous") is not False:
                raise ApiError(ErrorCode.FORBIDDEN)
            identities = user.get("identities")
            if not isinstance(identities, list):
                raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
            apple = next((i for i in identities if i.get("provider") == "apple"), None)
            if body.apple_authorization_code:
                if not apple or not apple.get("id"):
                    raise ApiError(ErrorCode.FORBIDDEN)
                await _revoke_apple(client, config, body.apple_authorization_code, apple["id"])
            # Never forward the user's bearer to the admin endpoint. Only the verified
            # UUID can select a target. GoTrue returns 200 + {} on permanent deletion.
            deleted = await client.request(
                "DELETE",
                f"{origin}/admin/users/{owner}",
                headers=admin,
                json={"should_soft_delete": False},
            )
            if _object(deleted) != {}:
                raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
            return AccountDeleted(
                deleted=True,
                apple_manual_revocation=bool(apple and not body.apple_authorization_code),
            )
    except (TimeoutError, httpx2.HTTPError, ValueError, TypeError, AttributeError, jwt.PyJWTError):
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE) from None


@router.get("/delete-account", response_class=HTMLResponse, include_in_schema=False)
def deletion_page(request: Request):
    """Google Play web resource. No authentication, tracking, or automatic writes."""
    email = getattr(getattr(request.app.state, "settings", None), "deletion_support_email", None)
    if not email:
        raise ApiError(ErrorCode.DEPENDENCY_UNAVAILABLE)
    address = escape(email)
    link = "mailto:" + quote(email, safe="@") + "?subject=Delete%20my%20Hoosh%20account"
    return HTMLResponse(
        f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Delete your Hoosh account</title>
<style>
body {{margin:0;background:#faf6eb;color:#192d23;font:1.1rem/1.6 system-ui,sans-serif}}
main {{max-width:36rem;margin:auto;padding:6vh 1.5rem;overflow-wrap:anywhere}}
h1,h2 {{line-height:1.15}} h2 {{font-size:1.25rem;margin-top:2rem}}
a {{display:inline-block;padding:.85rem 1.3rem;background:#174632;color:white;
border-radius:2rem;font-weight:600}} a:focus {{outline:3px solid #b34b24;outline-offset:4px}}
</style></head><body><main><strong>Hoosh</strong><h1>Delete your Hoosh account</h1>
<p>You can request permanent deletion without installing the app. Email us from the
address you use for Hoosh. If you no longer have access, tell us so we can verify
ownership another way. Never include passwords, sign-in codes or tokens.</p>
<a href="{link}">Request account deletion by email</a>
<p>Or write to <strong>{address}</strong> with the subject “Delete my Hoosh account”.
We’ll verify ownership, tell you when to expect deletion and confirm when it’s complete.</p>
<h2>What gets deleted?</h2><p>Your Hoosh login, profile, preferences, plans, quests,
recommendations, History, streaks, credits and Dino progress will be permanently removed.
This cannot be undone. Your Google and Apple accounts, calendars and tasks stay intact.</p>
<p>We aim to delete your account and associated data within 30 days of confirming
your request, subject to legal retention duties and any shorter deadline required by law.
See our <a href="/privacy">Privacy Policy</a> for retention details.</p>
<h2>Still have the app?</h2><p>Open Settings, then Account, and choose Delete account to delete directly
and clear this account’s protection on that device. A web request cannot clear offline
devices. Stop protection on other devices and clear Hoosh’s local data there.</p>
</main></body></html>""",
        headers={
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            "Referrer-Policy": "no-referrer",
            "Cache-Control": "no-store",
        },
    )
