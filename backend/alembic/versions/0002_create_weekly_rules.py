"""Create weekly schedule rules."""

import sqlalchemy as sa
from alembic import op


revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "weekly_rules",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("teacher_id", sa.Integer(), nullable=False),
        sa.Column("weekday", sa.Integer(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["teacher_id"], ["teachers.id"], name="fk_weekly_rules_teacher"),
        sa.CheckConstraint("weekday BETWEEN 0 AND 6", name="ck_weekly_rules_weekday"),
        sa.CheckConstraint("end_time > start_time", name="ck_weekly_rules_time_order"),
        sa.CheckConstraint("duration_minutes > 0", name="ck_weekly_rules_duration"),
    )
    op.create_index("ix_weekly_rules_teacher_id", "weekly_rules", ["teacher_id"])


def downgrade() -> None:
    op.drop_table("weekly_rules")
