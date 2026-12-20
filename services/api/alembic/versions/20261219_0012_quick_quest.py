"""Permit the quick quest completion amount without rewriting history."""

from alembic import op

revision = "20261219_0012"
down_revision = "20261205_0011"


def replace_check(amounts):
    name = op.f("ck_reward_entries_amount_range")
    op.drop_constraint(name, "reward_entries", schema="public", type_="check")
    op.create_check_constraint(name, "reward_entries", f"amount IN ({amounts})", schema="public")


def upgrade():
    replace_check("-20, -10, 0, 5, 20, 30, 35, 50")


def downgrade():
    # Fail transactionally if a completion has already been recorded.
    replace_check("-20, -10, 0, 5, 20, 30, 50")
