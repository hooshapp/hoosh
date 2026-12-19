from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest

from app.core.errors import ApiError
from app.repositories import rewards


def test_quick_completion_only_once_after_five_minutes(monkeypatch):
    owner, encounter = uuid4(), uuid4()
    now = datetime.now(UTC)
    session = Mock()
    entries = {}
    wallet = SimpleNamespace(balance=30, revision=1)
    monkeypatch.setattr(rewards, "require_user_context", lambda _: owner)
    monkeypatch.setattr(rewards, "locked", lambda *_: wallet)
    session.get.side_effect = lambda _, key: entries.get(key)
    session.add.side_effect = lambda row: entries.update({(row.user_id, row.source): row})
    session.scalar.return_value = None
    with pytest.raises(ApiError):
        rewards.quick_quest(session, encounter, False, now)
    session.scalar.return_value = "accepted"
    with pytest.raises(ApiError):
        rewards.quick_quest(session, encounter, True, now)
    for _ in range(2):
        assert rewards.quick_quest(session, encounter, False, now)["credits"] == 0
    with pytest.raises(ApiError):
        rewards.quick_quest(session, encounter, True, now + timedelta(seconds=299))
    assert wallet.balance == 30
    for _ in range(2):
        assert (
            rewards.quick_quest(session, encounter, True, now + timedelta(minutes=5))["credits"]
            == 35
        )
    assert wallet.balance == 65
