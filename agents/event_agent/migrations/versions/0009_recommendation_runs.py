import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0009"
down_revision = "0008"


def upgrade():
    op.create_table(
        "recommendation_runs",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("user_id", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("result", JSONB()),
        sa.Column("error", sa.Text()),
        schema="event",
    )
    op.create_index(
        "ix_recommendation_runs_user", "recommendation_runs", ["user_id", "created_at"], schema="event",
    )


def downgrade():
    op.drop_index("ix_recommendation_runs_user", "recommendation_runs", schema="event")
    op.drop_table("recommendation_runs", schema="event")
