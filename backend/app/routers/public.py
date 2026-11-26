import re
from datetime import date, datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BeforeValidator
from sqlalchemy import Date, cast, func, select

from app.auth.dependencies import DatabaseSession
from app.models import Slot, Teacher
from app.schemas.public import PublicSlot, PublicTeacherProfile


router = APIRouter(prefix="/api/public/teachers", tags=["public"])
BOOKING_LEAD_TIME = timedelta(hours=24)


def require_iso_date(value: str) -> str:
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Use YYYY-MM-DD")
    return value


DateQuery = Annotated[date, BeforeValidator(require_iso_date), Query()]


def get_public_teacher(slug: str, session: DatabaseSession) -> Teacher:
    teacher = session.scalar(select(Teacher).where(Teacher.public_slug == slug))
    if teacher is None:
        raise HTTPException(status_code=404, detail="Teacher not found")
    return teacher


def get_utc_now() -> datetime:
    return datetime.now(timezone.utc)


PublicTeacher = Annotated[Teacher, Depends(get_public_teacher)]


@router.get("/{slug}", response_model=PublicTeacherProfile)
def get_profile(teacher: PublicTeacher) -> Teacher:
    return teacher


@router.get("/{slug}/slots", response_model=list[PublicSlot])
def get_slots(
    date_from: DateQuery,
    date_to: DateQuery,
    teacher: PublicTeacher,
    session: DatabaseSession,
    now: Annotated[datetime, Depends(get_utc_now)],
) -> list[Slot]:
    if date_from > date_to:
        raise HTTPException(
            status_code=422,
            detail=[{
                "loc": ["query", "date_to"],
                "msg": "date_to must be on or after date_from",
                "type": "value_error",
            }],
        )

    local_start_date = cast(func.timezone(teacher.timezone, Slot.starts_at), Date)
    slots = session.scalars(
        select(Slot)
        .where(
            Slot.teacher_id == teacher.id,
            Slot.status == "open",
            Slot.starts_at >= now + BOOKING_LEAD_TIME,
            local_start_date.between(date_from, date_to),
        )
        .order_by(Slot.starts_at, Slot.id)
    )
    return list(slots)
