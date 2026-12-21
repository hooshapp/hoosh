from fastapi.testclient import TestClient

from app.application import create_app
from app.core.config import Settings


def test_public_policy_callback_and_app_links(monkeypatch):
    app = create_app()
    with TestClient(app) as client:
        response = client.get("/privacy")
        assert response.status_code == 200 and "Hoosh" in response.text
        assert "Accessibility" in response.text and "/delete-account" in response.text
        assert "script" not in response.text.split("<body>")[0]
        fallback = client.get("/auth/callback?code=private-qa-code")
        assert "private-qa-code" not in fallback.text
        assert fallback.headers["cache-control"] == "no-store"
        assert fallback.headers["referrer-policy"] == "no-referrer"
        path = "/.well-known/assetlinks.json"
        assert client.get(path).json() == []
        fingerprint = ":".join(["af"] * 32)
        for package in ("com.hoosh.disconnect.dev", "com.hoosh.rehearsal", "com.example.qa"):
            app.state.settings = Settings(
                _env_file=None,
                android_app_link_package=package,
                android_app_link_sha256=fingerprint,
            )
            assert client.get(path).json() == []
        app.state.settings = Settings(
            _env_file=None,
            android_app_link_package="org.hooshfixture.app",
            android_app_link_sha256=fingerprint,
        )
        links = client.get(path)
        assert links.status_code == 200 and links.headers["content-type"] == "application/json"
        assert links.json()[0]["target"]["sha256_cert_fingerprints"] == [fingerprint.upper()]
        assert links.json()[0]["target"]["package_name"] == "org.hooshfixture.app"
        monkeypatch.setenv("RENDER_GIT_COMMIT", "a" * 40)
        assert client.get("/healthz").headers["x-hoosh-revision"] == "a" * 40
        monkeypatch.setenv("RENDER_GIT_COMMIT", "untrusted")
        assert "x-hoosh-revision" not in client.get("/healthz").headers
