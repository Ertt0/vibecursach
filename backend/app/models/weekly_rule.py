from datetime import time

from sqlalchemy import CheckConstraint, ForeignKey, Index, Time
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class WeeklyRule(Base):
    __tablename__ = "weekly_rules"
    __table_args__ = (
        CheckConstraint("weekday BETWEEN 0 AND 6", name="ck_weekly_rules_weekday"),
        CheckConstraint("end_time > start_time", name="ck_weekly_rules_time_order"),
        CheckConstraint("duration_minutes > 0", name="ck_weekly_rules_duration"),
        Index("ix_weekly_rules_teacher_id", "teacher_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    teacher_id: Mapped[int] = mapped_column(
        ForeignKey("teachers.id", name="fk_weekly_rules_teacher")
    )
    weekday: Mapped[int]
    start_time: Mapped[time] = mapped_column(Time())
    end_time: Mapped[time] = mapped_column(Time())
    duration_minutes: Mapped[int]
