"""Add student cancellation fields to bookings."""

import sqlalchemy as sa
from alembic import op


revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("bookings", sa.Column("cancel_token_hash", sa.String(64), nullable=True))
    op.add_column("bookings", sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint("uq_bookings_cancel_token_hash", "bookings", ["cancel_token_hash"])


def downgrade() -> None:
    op.drop_constraint("uq_bookings_cancel_token_hash", "bookings", type_="unique")
    op.drop_column("bookings", "cancelled_at")
    op.drop_column("bookings", "cancel_token_hash")
