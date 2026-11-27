from collections.abc import Callable
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select

from app.auth.dependencies import DatabaseSession
from app.models import Slot, Teacher
from app.schemas.booking import BookingRequest, CancellationRequest, CancelledBooking, CreatedBooking
from app.schemas.public import PublicSlot, PublicTeacherProfile
from app.schemas.schedule import DateQuery
from app.services.booking import BOOKING_LEAD_TIME, active_booking_for_slot, cancel_booking, create_booking
from app.services.schedule import slots_in_period, validate_query_period


router = APIRouter(prefix="/api/public", tags=["public"])


def get_public_teacher(slug: str, session: DatabaseSession) -> Teacher:
    teacher = session.scalar(select(Teacher).where(Teacher.public_slug == slug))
    if teacher is None:
        raise HTTPException(status_code=404, detail="Teacher not found")
    return teacher


def get_utc_now() -> datetime:
    return datetime.now(timezone.utc)


def get_booking_clock() -> Callable[[], datetime]:
    return get_utc_now


PublicTeacher = Annotated[Teacher, Depends(get_public_teacher)]


@router.get("/teachers/{slug}", response_model=PublicTeacherProfile)
def get_profile(teacher: PublicTeacher) -> Teacher:
    return teacher


@router.get("/teachers/{slug}/slots", response_model=list[PublicSlot])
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
            ~active_booking_for_slot(),
        )
    )
    return list(slots)


@router.post("/bookings", response_model=CreatedBooking, status_code=201)
def book_slot(
    body: BookingRequest,
    session: DatabaseSession,
    clock: Annotated[Callable[[], datetime], Depends(get_booking_clock)],
) -> CreatedBooking:
    return create_booking(session, body, clock)


@router.post("/bookings/cancel", response_model=CancelledBooking)
def cancel_student_booking(
    body: CancellationRequest,
    session: DatabaseSession,
    clock: Annotated[Callable[[], datetime], Depends(get_booking_clock)],
) -> CancelledBooking:
    return cancel_booking(session, body.token, clock)
