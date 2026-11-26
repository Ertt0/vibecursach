from typing import Annotated

from fastapi import APIRouter, Depends, Path
from sqlalchemy import delete

from app.auth.dependencies import DatabaseSession, get_current_teacher
from app.models import Booking, Teacher, WeeklyRule
from app.schemas.auth import TeacherProfile
from app.schemas.booking import TeacherBooking
from app.schemas.schedule import DateQuery, GenerationResult, SlotPeriod, TeacherSlot, WeeklySchedule
from app.services.booking import active_booking_for_slot, lock_slot, slot_already_booked, slot_is_booked
from app.services.schedule import (
    generate_slots,
    lock_schedule,
    read_weekly_rules,
    slots_in_period,
    validate_query_period,
)


router = APIRouter(prefix="/api/teacher", tags=["teacher"])
CurrentTeacher = Annotated[Teacher, Depends(get_current_teacher)]


@router.get("/me", response_model=TeacherProfile)
def get_profile(teacher: CurrentTeacher) -> Teacher:
    return teacher


@router.get("/schedule/rules", response_model=WeeklySchedule)
def get_rules(teacher: CurrentTeacher, session: DatabaseSession):
    return {"rules": read_weekly_rules(session, teacher.id)}


@router.post("/schedule/rules", response_model=WeeklySchedule)
def replace_rules(body: WeeklySchedule, teacher: CurrentTeacher, session: DatabaseSession):
    lock_schedule(session, teacher.id)
    session.execute(delete(WeeklyRule).where(WeeklyRule.teacher_id == teacher.id))
    rules = [
        WeeklyRule(teacher_id=teacher.id, **rule.model_dump())
        for rule in body.rules
    ]
    session.add_all(rules)
    session.commit()
    return body


@router.post("/slots/generate", response_model=GenerationResult)
def generate(body: SlotPeriod, teacher: CurrentTeacher, session: DatabaseSession):
    count = generate_slots(session, teacher, body.date_from, body.date_to)
    session.commit()
    return GenerationResult(created_count=count)


@router.get("/slots", response_model=list[TeacherSlot])
def get_slots(
    date_from: DateQuery,
    date_to: DateQuery,
    teacher: CurrentTeacher,
    session: DatabaseSession,
) -> list[TeacherSlot]:
    validate_query_period(date_from, date_to)
    rows = session.execute(
        slots_in_period(teacher, date_from, date_to).add_columns(active_booking_for_slot())
    )
    return [
        TeacherSlot(id=slot.id, starts_at=slot.starts_at, ends_at=slot.ends_at,
                    status=slot.status, is_booked=is_booked)
        for slot, is_booked in rows
    ]


@router.patch("/slots/{id}/block", response_model=TeacherSlot)
def block_slot(
    id: Annotated[int, Path(gt=0, le=2_147_483_647)],
    teacher: CurrentTeacher,
    session: DatabaseSession,
) -> TeacherSlot:
    slot = lock_slot(session, teacher.id, id)
    if slot_is_booked(session, slot.id):
        raise slot_already_booked()
    slot.status = "blocked"
    response = TeacherSlot.model_validate(slot)
    session.commit()
    return response


@router.get("/bookings", response_model=list[TeacherBooking])
def get_bookings(
    date_from: DateQuery,
    date_to: DateQuery,
    teacher: CurrentTeacher,
    session: DatabaseSession,
) -> list[TeacherBooking]:
    validate_query_period(date_from, date_to)
    rows = session.execute(
        slots_in_period(teacher, date_from, date_to).join(Booking).add_columns(Booking).order_by(Booking.id)
    )
    return [
        TeacherBooking(
            id=booking.id, slot_id=slot.id, status=booking.status, starts_at=slot.starts_at,
            ends_at=slot.ends_at, first_name=booking.first_name, last_name=booking.last_name,
            email=booking.email,
        )
        for slot, booking in rows
    ]
