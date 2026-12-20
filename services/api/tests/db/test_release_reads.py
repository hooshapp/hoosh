"""Small concurrent Home read burst on the isolated PostgreSQL fixture only."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from threading import Barrier
from time import perf_counter

import pytest

from app.db.engine import Database
from app.repositories.profiles import read_own_profile
from app.repositories.quests import list_own_quests
from app.repositories.rewards import view
from app.repositories.settings import read_own_settings


@pytest.mark.database
def test_concurrent_home_reads(db_settings, profile_accounts):
    db = Database(db_settings.model_copy(update={"db_pool_size": 2}))
    start = Barrier(8)

    def read_home(index):
        account = profile_accounts[index % 2]
        start.wait(timeout=10)
        before = perf_counter()
        with db.transaction(account) as session:
            assert read_own_profile(session).user_id == account.user_id
        with db.transaction(account) as session:
            assert read_own_settings(session) is None
        with db.transaction(account) as session:
            assert view(session, datetime.now(UTC)).user_id == account.user_id
        with db.transaction(account) as session:
            assert not list_own_quests(session, None, 10)
        return perf_counter() - before

    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            times = sorted(pool.map(read_home, range(24)))
        print(f"24 Home reads, 96 transactions, 8 workers, pool 2, p95 {times[22]:.3f}s")
    finally:
        db.close()
