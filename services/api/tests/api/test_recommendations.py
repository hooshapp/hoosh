import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import httpx2
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.domain import ai_nudges
from app.domain.quest_occurrences import occurrence
from app.domain.recommendations import offer, one_time_definition
from app.schemas.recommendations import RecommendationAction
from tests.auth.support import settings
from tests.support.http import authenticated_app


@pytest.mark.parametrize(
    "patch",
    [
        {"action": "completed"},
        {"offer_id": "bad"},
        {"credits": 50},
        {"packages": ["private.app"]},
        {"title": "untrusted advice"},
    ],
)
def test_reject_client_decision_claims(patch):
    with pytest.raises(ValidationError):
        RecommendationAction.model_validate(dict(offer_id=str(uuid4()), action="accepted") | patch)


@pytest.mark.parametrize(
    "stamp", ["2026-11-15T04:59:30+00:00", "2026-11-01T06:50:00+00:00", "2026-03-08T06:50:00+00:00"]
)
def test_saved_zone_midnight_and_fall_back_offer(stamp):
    now = datetime.fromisoformat(stamp)
    prefs = SimpleNamespace(
        revision=1,
        activities={"selected_activity_ids": ["reading"]},
        plan_draft={"timezone_id": "America/New_York"},
    )
    value = offer(uuid4(), prefs, now)
    definition = one_time_definition(value, now)
    from zoneinfo import ZoneInfo

    local = now.astimezone(ZoneInfo(value.timezone_id))
    # Resolver chooses a valid future start even during the repeated fall-back hour.
    day = local.date()
    if definition.start_local < local.strftime("%H:%M"):
        day += timedelta(days=1)
    times = occurrence(definition, day, day)
    assert times and times[0] > now
    assert times[1] - times[0] == timedelta(minutes=value.duration_minutes)
    assert definition.repeat == "none"
    assert value.expires_at.tzinfo == UTC


def test_auth_and_bounded_json_before_database(monkeypatch):
    app, headers = authenticated_app(monkeypatch, settings())
    with TestClient(app) as client:
        assert client.get("/v1/recommendations/current").status_code == 401
        assert client.put("/v1/recommendations/decision", json={}).status_code == 401
        assert (
            client.put(
                "/v1/recommendations/decision", headers=headers, content="x" * 16385
            ).status_code
            == 413
        )
        assert (
            client.put(
                "/v1/recommendations/decision",
                headers=headers | {"Content-Type": "application/json"},
                content='{"action":"accepted","action":"skipped"}',
            ).status_code
            == 422
        )


def test_nudge_copy_requires_auth_and_falls_back_when_disabled(monkeypatch):
    app, headers = authenticated_app(monkeypatch, settings())
    endpoint = "/v1/recommendations/nudge-copy?activity=reading&tone=Playful"
    with TestClient(app) as client:
        assert client.get(endpoint).status_code == 401
        response = client.get(endpoint, headers=headers)
        assert response.status_code == 200 and response.json() is None
        assert client.get(endpoint.replace("Playful", "wrong"), headers=headers).status_code == 422


def test_nudge_copy_uses_only_the_saved_activity_label_and_tone(monkeypatch):
    app, headers = authenticated_app(
        monkeypatch, settings(openai_api_key="fixture-key", openai_nudge_model="fixture-model")
    )
    generated = {
        "quarter": "Put your book within reach.",
        "halfway": "Put the phone down when you turn the page.",
        "three_quarters": "Open the book and read the first line.",
        "quest_title": "Read one page",
    }
    sent = []

    def post(_client, url, **kwargs):
        assert url == "https://api.openai.com/v1/responses"
        sent.append(kwargs["json"])
        payload = {"status": "incomplete"} if len(sent) > 1 else {
            "status": "completed",
            "output": [{"type": "message", "role": "assistant",
                        "content": [{"type": "output_text", "text": json.dumps(generated)}]}],
        }
        return httpx2.Response(200, json=payload, request=httpx2.Request("POST", url))

    monkeypatch.setattr(ai_nudges.httpx2.Client, "post", post)
    monkeypatch.setattr(ai_nudges, "_generation_retry_at", {})
    ai_nudges._daily_pack.cache_clear()
    try:
        endpoint = "/v1/recommendations/nudge-copy?activity=reading&tone=Playful"
        with TestClient(app) as client:
            assert client.get(endpoint, headers=headers).json() == generated
            assert client.get(endpoint, headers=headers).json() == generated
            unknown = endpoint.replace("reading", "private-activity")
            assert client.get(unknown, headers=headers).json() is None
            failure = endpoint.replace("Playful", "Direct")
            assert client.get(failure, headers=headers).json() is None
            assert client.get(failure, headers=headers).json() is None
        assert len(sent) == 2
        assert json.loads(sent[0]["input"]) == {"activity": "Reading", "tone": "Playful"}
        assert sent[0]["store"] is False
    finally:
        ai_nudges._daily_pack.cache_clear()


def test_quest_copy_validates_and_caches_duration_and_variant_independently(monkeypatch):
    app, headers = authenticated_app(
        monkeypatch, settings(openai_api_key="fixture-key", openai_nudge_model="gpt-6-luna")
    )
    prompts = []

    def generate(_client, *, api_key, model, activity_id, tone, quest_minutes, quest_variant):
        prompts.append(
            ai_nudges.nudge_request(model, activity_id, tone, quest_minutes, quest_variant)
        )
        return ai_nudges.NudgeCopy(
            quarter="Get ready to take a break.",
            halfway="Set a stopping point.",
            three_quarters="Start with a short offline activity.",
            quest_title=f"Try activity {quest_variant + 1}",
        )

    monkeypatch.setattr(ai_nudges, "generate_nudge_copy", generate)
    ai_nudges._daily_pack.cache_clear()
    try:
        endpoint = "/v1/recommendations/nudge-copy?activity=general&tone=Playful&quest_minutes=10"
        with TestClient(app) as client:
            assert client.get(endpoint, headers=headers).json()["quest_title"] == "Try activity 1"
            assert client.get(endpoint, headers=headers).json()["quest_title"] == "Try activity 1"
            changed = client.get(endpoint + "&quest_variant=1", headers=headers)
            assert changed.json()["quest_title"] == "Try activity 2"
            assert client.get(endpoint + "&quest_variant=4", headers=headers).status_code == 422
            assert client.get(endpoint.replace("=10", "=60"), headers=headers).status_code == 422
        assert len(prompts) == 2
        assert json.loads(prompts[1]["input"]) == {
            "activity": "an offline activity",
            "tone": "Playful",
        }
        assert prompts[1]["reasoning"] == {"effort": "none"}
        assert "10 minutes" in prompts[1]["instructions"]
        assert "Suggest a playful experiment." in prompts[1]["instructions"]
    finally:
        ai_nudges._daily_pack.cache_clear()
