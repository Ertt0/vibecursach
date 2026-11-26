"""Create teachers and slots."""

from alembic import op
import sqlalchemy as sa


revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "teachers",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("first_name", sa.String(100), nullable=False),
        sa.Column("last_name", sa.String(100), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("public_slug", sa.String(100), nullable=False),
        sa.Column("timezone", sa.String(100), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email", name="uq_teachers_email"),
        sa.UniqueConstraint("public_slug", name="uq_teachers_public_slug"),
    )
    op.create_table(
        "slots",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("teacher_id", sa.Integer(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(7), server_default="open", nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["teacher_id"], ["teachers.id"], name="fk_slots_teacher"),
        sa.CheckConstraint("ends_at > starts_at", name="ck_slots_time_order"),
        sa.CheckConstraint("status IN ('open', 'blocked')", name="ck_slots_status"),
        sa.UniqueConstraint("teacher_id", "starts_at", "ends_at", name="uq_slots_interval"),
    )


def downgrade() -> None:
    op.drop_table("slots")
    op.drop_table("teachers")
