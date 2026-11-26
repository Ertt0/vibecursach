from datetime import datetime
from typing import Literal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Slot(Base):
    __tablename__ = "slots"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ck_slots_time_order"),
        CheckConstraint("status IN ('open', 'blocked')", name="ck_slots_status"),
        UniqueConstraint("teacher_id", "starts_at", "ends_at", name="uq_slots_interval"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    teacher_id: Mapped[int] = mapped_column(ForeignKey("teachers.id", name="fk_slots_teacher"))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[Literal["open", "blocked"]] = mapped_column(String(7), server_default="open")
