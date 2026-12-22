from contextlib import nullcontext

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.domain import ai_nudges as ai
from app.domain import generation_limits as limits
from tests.auth.support import settings
from tests.support.http import authenticated_app


def test_bounded_accounts_and_reset(monkeypatch):
    now = [1]
    monkeypatch.setattr(limits, "monotonic", lambda: now[0])
    window = limits.WindowLimit(60, 2)
    assert window.admit("a", 1) and not window.admit("a", 1)
    assert window.admit("b", 1) and not window.admit("c", 1)
    now[0] = 61
    assert window.admit("a", 1) and window.admit("c", 1)


@pytest.mark.parametrize("mode", ["quest", "holiday", "daily"])
def test_failed_copy_recovers_then_hits_cache_without_more_spend(monkeypatch, mode):
    now = [1]
    monkeypatch.setattr(ai, "monotonic", lambda: now[0])
    monkeypatch.setattr(ai, "_generation_retry_at", {})
    monkeypatch.setattr(limits, "paid_attempts", limits.WindowLimit(86400, 1))
    monkeypatch.setattr(ai.httpx2, "Client", nullcontext)
    config = Settings(
        _env_file=None, openai_api_key="test", openai_nudge_model=mode, nudge_generation_limit=2
    )
    calls = []

    def generate(*args, **kwargs):
        calls.append(1)
        if len(calls) == 1:
            raise ValueError("temporary")
        return ai.NudgeCopy(
            quarter="One", halfway="Two", three_quarters="Three", quest_title="Read one page"
        )

    monkeypatch.setattr(ai, "generate_nudge_copy", generate)

    def read():
        if mode == "quest":
            return ai.cached_quest_copy(config, "reading", "Direct", 10, False)
        if mode == "holiday":
            return ai.cached_holiday_nudge_copy(config, "reading", "Direct", "New Year's Day")
        return ai.cached_nudge_copy(config, "reading", "Direct")

    ai._daily_pack.cache_clear()
    assert read() is None and read() is None and len(calls) == 1
    now[0] += 301
    assert read() is not None and read() is not None
    assert ai.cached_nudge_copy(config, "reading", "Playful") is None
    assert len(calls) == 2
    ai._daily_pack.cache_clear()


def test_signed_in_limit_returns_local_fallback(monkeypatch):
    app, headers = authenticated_app(monkeypatch, settings())
    app.state.settings = Settings(_env_file=None, nudge_requests_per_minute=1)
    monkeypatch.setattr(limits, "requests", limits.WindowLimit(60, 100))
    calls = []
    monkeypatch.setattr(
        "app.api.v1.recommendations.cached_nudge_copy", lambda *args: calls.append(1)
    )
    with TestClient(app) as client:
        endpoint = "/v1/recommendations/nudge-copy?activity=reading&tone=Playful"
        for _ in range(2):
            response = client.get(endpoint, headers=headers)
            assert response.status_code == 200 and response.json() is None
    assert calls == [1]


def test_disabled_budget_or_busy_worker_returns_fallback_without_spend(monkeypatch):
    config = Settings(
        _env_file=None, openai_api_key="test", openai_nudge_model="unit", nudge_generation_limit=0
    )
    monkeypatch.setattr(limits, "paid_attempts", limits.WindowLimit(86400, 1))
    monkeypatch.setattr(ai.httpx2, "Client", lambda: pytest.fail("unexpected provider call"))
    assert ai.cached_nudge_copy(config, "reading", "Direct") is None
    monkeypatch.setattr(limits, "in_flight", limits.BoundedSemaphore(0))
    enabled = config.model_copy(update={"nudge_generation_limit": 1})
    assert ai.cached_nudge_copy(enabled, "reading", "Direct") is None
    assert limits.paid_attempts.admit("generation", 1)
