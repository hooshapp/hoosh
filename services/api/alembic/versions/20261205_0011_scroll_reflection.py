"""Store voluntary scrolling reflections independently of personalization."""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "20261205_0011"
down_revision = "20261205_0010"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "user_settings",
        sa.Column("scroll_reflection", JSONB(none_as_null=True), nullable=True),
        schema="public",
    )


def downgrade():
    op.execute(
        "DO $$ BEGIN IF EXISTS (SELECT 1 FROM public.user_settings WHERE "
        "scroll_reflection IS NOT NULL) THEN RAISE EXCEPTION "
        "'Scrolling reflections must be retained'; END IF; END $$"
    )
    op.drop_column("user_settings", "scroll_reflection", schema="public")
