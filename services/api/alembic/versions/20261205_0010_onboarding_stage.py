"""Track questionnaire progress using the owner-scoped settings revision."""

import sqlalchemy as sa

from alembic import op

revision = "20261205_0010"
down_revision = "20261124_0009"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "user_settings", sa.Column("onboarding_stage", sa.Text(), nullable=True), schema="public"
    )
    op.create_check_constraint(
        op.f("ck_user_settings_onboarding_stage_valid"),
        "user_settings",
        "onboarding_stage IN ('questions', 'ready_for_plan', 'complete')",
        schema="public",
    )


def downgrade():
    op.drop_constraint(
        op.f("ck_user_settings_onboarding_stage_valid"),
        "user_settings",
        schema="public",
        type_="check",
    )
    op.drop_column("user_settings", "onboarding_stage", schema="public")
