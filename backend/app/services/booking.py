from collections.abc import Callable
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Booking, Slot
from app.schemas.auth import normalize_email
from app.schemas.booking import BookingRequest, PublicBooking
from app.services.schedule import lock_schedule


BOOKING_LEAD_TIME = timedelta(hours=24)


def active_booking_for_slot():
    return select(Booking.id).where(Booking.slot_id == Slot.id, Booking.status == "booked").exists()


def slot_already_booked() -> HTTPException:
    return HTTPException(
        status_code=409,
        detail={"code": "SLOT_ALREADY_BOOKED", "message": "This time is already booked"},
    )


def lock_slot(session: Session, teacher_id: int, slot_id: int) -> Slot:
    # Use the same lock order for booking and blocking. The teacher lock also
    # serializes eligibility checks across different slots for the same email.
    lock_schedule(session, teacher_id)
    slot = session.scalar(
        select(Slot).where(Slot.id == slot_id, Slot.teacher_id == teacher_id).with_for_update()
    )
    if slot is None:
        raise HTTPException(status_code=404, detail="Slot not found")
    return slot


def slot_is_booked(session: Session, slot_id: int) -> bool:
    return bool(session.scalar(select(active_booking_for_slot()).where(Slot.id == slot_id)))


def create_booking(
    session: Session, body: BookingRequest, clock: Callable[[], datetime],
) -> PublicBooking:
    teacher_id = session.scalar(select(Slot.teacher_id).where(Slot.id == body.slot_id))
    if teacher_id is None:
        raise HTTPException(status_code=404, detail="Slot not found")

    slot = lock_slot(session, teacher_id, body.slot_id)
    now = clock()
    if slot.status == "blocked":
        raise HTTPException(
            status_code=409,
            detail={"code": "SLOT_BLOCKED", "message": "This time is blocked"},
        )
    if slot_is_booked(session, slot.id):
        raise slot_already_booked()
    if slot.starts_at < now + BOOKING_LEAD_TIME:
        raise HTTPException(
            status_code=400,
            detail={"code": "BOOKING_TOO_LATE", "message": "Book at least 24 hours in advance"},
        )

    normalized_email = normalize_email(body.email)
    future_booking = (
        select(Booking.id)
        .join(Slot)
        .where(
            Slot.teacher_id == teacher_id,
            Slot.starts_at > now,
            Booking.normalized_email == normalized_email,
            Booking.status == "booked",
        )
        .exists()
    )
    if session.scalar(select(future_booking)):
        raise HTTPException(
            status_code=409,
            detail={"code": "ACTIVE_BOOKING_EXISTS", "message": "An active future booking already exists"},
        )

    booking = Booking(**body.model_dump(), normalized_email=normalized_email)
    session.add(booking)
    try:
        session.flush()
        response = PublicBooking(
            id=booking.id, slot_id=slot.id, status=booking.status,
            starts_at=slot.starts_at, ends_at=slot.ends_at,
        )
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        if getattr(getattr(exc.orig, "diag", None), "constraint_name", None) == "uq_bookings_active_slot":
            raise slot_already_booked() from exc
        raise
    return response
