from datetime import datetime
from typing import Literal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


BookingStatus = Literal["booked", "cancelled", "attended", "no_show"]


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint(
            "status IN ('booked', 'cancelled', 'attended', 'no_show')",
            name="ck_bookings_status",
        ),
        UniqueConstraint("cancel_token_hash", name="uq_bookings_cancel_token_hash"),
        Index("ix_bookings_slot_id", "slot_id"),
        Index(
            "uq_bookings_active_slot", "slot_id", unique=True,
            postgresql_where=text("status = 'booked'"),
        ),
        Index(
            "ix_bookings_active_email", "normalized_email",
            postgresql_where=text("status = 'booked'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    slot_id: Mapped[int] = mapped_column(ForeignKey("slots.id", name="fk_bookings_slot"))
    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(254))
    normalized_email: Mapped[str] = mapped_column(String(254))
    status: Mapped[BookingStatus] = mapped_column(String(9), server_default="booked")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    cancel_token_hash: Mapped[str | None] = mapped_column(String(64))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
