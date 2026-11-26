from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select

from app.auth.dependencies import DatabaseSession
from app.models import Slot, Teacher
from app.schemas.public import PublicSlot, PublicTeacherProfile
from app.schemas.schedule import DateQuery
from app.services.schedule import slots_in_period, validate_query_period


router = APIRouter(prefix="/api/public/teachers", tags=["public"])
BOOKING_LEAD_TIME = timedelta(hours=24)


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
    validate_query_period(date_from, date_to)

    slots = session.scalars(
        slots_in_period(teacher, date_from, date_to).where(
            Slot.status == "open",
            Slot.starts_at >= now + BOOKING_LEAD_TIME,
        )
    )
    return list(slots)
