"""Only the guarded PG fixture substitutes an auth.users removal for GoTrue."""

from datetime import UTC, datetime

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.models import Profile
from app.models.history import HistoryRecord
from app.models.quest import UserQuest
from app.models.quest_execution import QuestOccurrenceOutcome, QuestScheduleVersion
from app.models.recommendations import RecommendationDecision
from app.models.rewards import RewardEntry, RewardStream, RewardWallet
from app.models.settings import UserSettings
from app.repositories.history import save
from app.repositories.quest_execution import put_outcome
from app.repositories.recommendations import current, decide
from app.repositories.rewards import ingest
from tests.api.test_account import CONFIRM, setup, user
from tests.db.test_history import NOW, body
from tests.db.test_quest_execution import DAY, create, schedule
from tests.db.test_recommendations import action
from tests.db.test_rewards import batch, signal
from tests.support import database

pytestmark = pytest.mark.database
TABLES = (
    Profile,
    UserSettings,
    UserQuest,
    QuestScheduleVersion,
    QuestOccurrenceOutcome,
    HistoryRecord,
    RewardWallet,
    RewardEntry,
    RewardStream,
    RecommendationDecision,
)


def seed(resource, owner):
    quest = create(resource, owner)
    schedule(resource, owner, quest)
    with resource.transaction(owner) as session:
        put_outcome(session, quest, 1, DAY, "completed", datetime(2026, 11, 12, 12, tzinfo=UTC))
        session.add(
            UserSettings(
                user_id=owner.user_id,
                activities={"selected_activity_ids": ["reading"], "custom_text": None},
                plan_draft=None,
            )
        )
        save(session, body(), NOW)
        ingest(session, batch([signal()]), NOW)
        decide(session, action(current(session, NOW), "skipped"), NOW)


def counts(resource, owner):
    with resource.transaction(owner) as session:
        return [session.scalar(select(func.count()).select_from(table)) for table in TABLES]


def test_account_removal_cascades_all_product_tables_for_one_owner(
    monkeypatch, db_environment, resource, profile_accounts
):
    a, b, _ = profile_accounts
    for owner in (a, b):
        seed(resource, owner)
    baseline = counts(resource, b)
    assert all(baseline) and counts(resource, a) == baseline

    def provider(request):
        if request.method == "GET":
            return user(a.user_id)
        assert request.url.path == f"/auth/v1/admin/users/{a.user_id}"
        with database.connect(db_environment, "TEST_MIGRATION_DATABASE_URL") as admin:
            assert admin.execute("DELETE FROM auth.users WHERE id=%s", (a.user_id,)).rowcount == 1
        return httpx2.Response(200, json={})

    app, headers = setup(monkeypatch, provider, subject=a.user_id)
    with TestClient(app) as client:
        assert (
            client.request("DELETE", "/v1/account", headers=headers, json=CONFIRM).status_code
            == 200
        )
    assert counts(resource, a) == [0] * len(TABLES)
    assert counts(resource, b) == baseline
