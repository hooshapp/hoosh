from fastapi.testclient import TestClient

from app.application import create_app


def make_client() -> TestClient:
    return TestClient(create_app(cors_origins=["http://localhost:8081"]))


def test_service_starts_without_database_or_auth_credentials():
    with make_client() as client:
        response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "disconnect-api"}


def test_configured_web_origin_can_send_authorization_header():
    with make_client() as client:
        response = client.options(
            "/healthz",
            headers={
                "Origin": "http://localhost:8081",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "Authorization",
            },
        )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:8081"


def test_unknown_browser_origin_is_not_allowed():
    with make_client() as client:
        response = client.options(
            "/healthz",
            headers={
                "Origin": "https://unknown.example",
                "Access-Control-Request-Method": "GET",
            },
        )
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_verification_page_is_public_private_and_does_not_echo_parameters():
    with make_client() as client:
        page = client.get("/auth/verified?code=synthetic-secret&flow=sample")
        assert page.status_code == 200
        assert "synthetic-secret" not in page.text
        assert page.headers["cache-control"] == "no-store"
        assert page.headers["referrer-policy"] == "no-referrer"
        assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
        for asset in ("dino.png", "style.css", "verify.js", "SpaceGrotesk_700Bold.ttf"):
            assert client.get(f"/verification-assets/{asset}").status_code == 200
