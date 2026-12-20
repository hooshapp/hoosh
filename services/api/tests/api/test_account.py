import json
import time

import httpx2
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from tests.auth.support import USER_A, USER_B, LocalSigner, settings
from tests.support.http import authenticated_app

SECRET = "sb_secret_test_private"
CONFIRM = {"confirmation": "DELETE"}


def setup(monkeypatch, handler, subject=USER_A, **options):
    config = settings(**{"supabase_deletion_secret": SECRET, **options})
    app, headers = authenticated_app(monkeypatch, config, claims={"sub": str(subject)})
    monkeypatch.setattr(
        "app.api.v1.account._client",
        lambda: httpx2.AsyncClient(transport=httpx2.MockTransport(handler), follow_redirects=False),
    )
    return app, headers


def user(owner=USER_A, identities=None):
    return httpx2.Response(
        200, json={"id": str(owner), "is_anonymous": False, "identities": identities or []}
    )


def test_confirmed_only_for_current_owner(monkeypatch):
    requests = []

    def handler(request):
        requests.append(request)
        return user() if request.method == "GET" else httpx2.Response(200, json={})

    app, headers = setup(monkeypatch, handler)
    with TestClient(app) as client:
        response = client.request("DELETE", "/v1/account", headers=headers, json=CONFIRM)
    assert response.status_code == 200
    assert response.json() == {"deleted": True, "apple_manual_revocation": False}
    assert response.headers["cache-control"] == "no-store"
    check, deletion = requests
    assert check.headers["authorization"] == headers["Authorization"]
    assert str(check.url) == "https://example.supabase.co/auth/v1/user"
    assert str(deletion.url) == f"https://example.supabase.co/auth/v1/admin/users/{USER_A}"
    assert deletion.method == "DELETE" and "authorization" not in deletion.headers
    assert deletion.headers["apikey"] == SECRET
    assert json.loads(deletion.content) == {"should_soft_delete": False}
    assert SECRET not in response.text + repr(app.state.settings)


def test_no_user_selector_or_implicit_confirmation(monkeypatch):
    calls = []
    app, headers = setup(monkeypatch, calls.append)
    with TestClient(app) as client:
        assert client.request("DELETE", "/v1/account", json=CONFIRM).status_code == 401
        for body in ({}, {"confirmation": True}, CONFIRM | {"user_id": str(USER_B)}):
            result = client.request("DELETE", "/v1/account", headers=headers, json=body)
            assert result.status_code == 422 and str(USER_B) not in result.text
        assert (
            client.request(
                "DELETE", "/v1/account?user_id=x", headers=headers, json=CONFIRM
            ).status_code
            == 403
        )
        assert (
            client.request(
                "DELETE", "/v1/account", headers=headers, json={"x": "a" * 17000}
            ).status_code
            == 413
        )
    assert not calls


@pytest.mark.parametrize(
    "failure",
    ["missing", "mismatch", "revoked", "redirect", "invalid", "timeout", "blocked", "unconfirmed"],
)
def test_no_false_success_or_privileged_retry(monkeypatch, failure):
    calls = []

    def handler(request):
        calls.append(request.method)
        if failure == "mismatch":
            return user(USER_B)
        if failure == "revoked":
            return httpx2.Response(401)
        if failure == "redirect":
            return httpx2.Response(307, headers={"location": "https://other.example"})
        if failure == "invalid":
            return httpx2.Response(200, text="private upstream failure")
        if request.method == "GET":
            return user()
        if failure == "timeout":
            raise httpx2.ReadTimeout("private upstream failure")
        return httpx2.Response(
            200 if failure == "unconfirmed" else 500, json={"error": "private upstream failure"}
        )

    app, headers = setup(
        monkeypatch, handler, supabase_deletion_secret=None if failure == "missing" else SECRET
    )
    with TestClient(app) as client:
        result = client.request("DELETE", "/v1/account", headers=headers, json=CONFIRM)
    assert result.status_code == {"mismatch": 403, "revoked": 401}.get(failure, 503)
    assert "private" not in result.text
    assert calls.count("DELETE") == int(failure in ("timeout", "blocked", "unconfirmed"))


@pytest.mark.parametrize("mode", ["native", "wrong_subject", "failed_revoke", "manual"])
def test_apple_link(monkeypatch, mode):
    calls = []
    apple = LocalSigner(algorithm="RS256")

    def handler(request):
        calls.append(request.url.path)
        if request.url.host == "appleid.apple.com":
            assert "apikey" not in request.headers and "authorization" not in request.headers
        if request.url.path == "/auth/v1/user":
            return user(identities=[{"provider": "apple", "id": "subject"}])
        if request.url.path == "/auth/token":
            now = int(time.time())
            return httpx2.Response(
                200,
                json={
                    "id_token": apple.token(
                        {
                            "iss": "https://appleid.apple.com",
                            "aud": "bundle",
                            "sub": "other" if mode == "wrong_subject" else "subject",
                            "iat": now - 5,
                            "exp": now + 60,
                        }
                    ),
                    "refresh_token": "private-refresh",
                },
            )
        if request.url.path == "/auth/keys":
            return httpx2.Response(200, json={"keys": [apple.jwk]})
        if request.url.path == "/auth/revoke":
            return httpx2.Response(400 if mode == "failed_revoke" else 200)
        return httpx2.Response(200, json={})

    app, headers = setup(
        monkeypatch, handler, apple_client_id="bundle", apple_client_secret="private-client-secret"
    )
    body = CONFIRM if mode == "manual" else CONFIRM | {"apple_authorization_code": "fresh"}
    with TestClient(app) as client:
        result = client.request("DELETE", "/v1/account", headers=headers, json=body)
    assert "private" not in result.text
    if mode in ("wrong_subject", "failed_revoke"):
        assert result.status_code == (403 if mode == "wrong_subject" else 503)
        assert not any("/admin/" in path for path in calls)
    else:
        assert result.json() == {"deleted": True, "apple_manual_revocation": mode == "manual"}
        assert calls[-1] == f"/auth/v1/admin/users/{USER_A}"
        if mode == "native":
            assert calls[-2] == "/auth/revoke"


def test_public_deletion_page_is_safe_and_independent_of_login(monkeypatch):
    app, _ = setup(monkeypatch, None, deletion_support_email="help+delete@example.test")
    with TestClient(app) as client:
        result = client.get("/delete-account")
        assert result.status_code == 200
        assert "Delete your Hoosh account" in result.text
        assert "30 days" in result.text and 'href="/privacy"' in result.text
        assert "mailto:help%2Bdelete@example.test" in result.text
        assert SECRET not in result.text
        assert "frame-ancestors 'none'" in result.headers["content-security-policy"]
        app.state.settings = Settings(_env_file=None)
        assert client.get("/delete-account").status_code == 503
