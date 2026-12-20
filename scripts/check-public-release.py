"""Anonymous GETs only. Compare a deployed Hoosh origin against local release inputs."""

import argparse
import json
import re
from pathlib import Path

import httpx2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--commit", required=True)
    parser.add_argument("--package", required=True)
    parser.add_argument("--play-sha256", required=True)
    args = parser.parse_args()
    if not (
        re.fullmatch(r"https://[a-z0-9.-]+\.[a-z]{2,}", args.origin)
        and re.fullmatch(r"[0-9a-f]{40}", args.commit)
        and re.fullmatch(r"[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+", args.package)
        and re.fullmatch(r"(?:[0-9a-fA-F]{2}:){31}[0-9a-fA-F]{2}", args.play_sha256)
    ):
        parser.error(
            "Expected an HTTPS origin, full Git SHA, package and Play SHA-256 with colons."
        )
    root = Path(__file__).resolve().parents[1]
    schema = json.loads(
        (root / "packages/contracts/openapi/foundation.openapi.json").read_text()
    )
    expected_links = [
        {
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": args.package,
                "sha256_cert_fingerprints": [args.play_sha256.upper()],
            },
        }
    ]
    checks = [
        (
            "/healthz",
            200,
            lambda r: (
                r.json()["status"] == "ok"
                and r.headers.get("x-hoosh-revision") == args.commit
            ),
        ),
        ("/openapi.json", 200, lambda r: r.json() == schema),
        (
            "/privacy",
            200,
            lambda r: "Privacy Policy" in r.text and "Accessibility" in r.text,
        ),
        ("/delete-account", 200, lambda r: "mailto:" in r.text and "Hoosh" in r.text),
        (
            "/auth/callback",
            200,
            lambda r: (
                r.headers.get("referrer-policy") == "no-referrer"
                and "no-store" in r.headers.get("cache-control", "")
                and "Return to Hoosh" in r.text
            ),
        ),
        (
            "/.well-known/assetlinks.json",
            200,
            lambda r: (
                r.headers.get("content-type", "").split(";")[0] == "application/json"
                and r.json() == expected_links
            ),
        ),
    ]
    for path in ("me", "settings", "rewards", "recommendations/nudge-copy"):
        checks.append(("/v1/" + path, 401, lambda r: True))
    passed = True
    with httpx2.Client(timeout=50, follow_redirects=False) as client:
        for path, status, check in checks:
            observed = "unavailable"
            try:
                response = client.get(args.origin + path)
                observed = str(response.status_code)
                ok = response.status_code == status and check(response)
            except (httpx2.HTTPError, ValueError, KeyError, TypeError):
                ok = False
            print("PASS" if ok else "FAIL", path, observed)
            passed &= ok
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
