from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import delete, update

from app.auth.dependencies import DatabaseSession, get_current_teacher
from app.models import Slot, Teacher, WeeklyRule
from app.schemas.auth import TeacherProfile
from app.schemas.schedule import DateQuery, GenerationResult, SlotPeriod, TeacherSlot, WeeklySchedule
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
) -> list[Slot]:
    validate_query_period(date_from, date_to)
    return list(session.scalars(slots_in_period(teacher, date_from, date_to)))


@router.patch("/slots/{id}/block", response_model=TeacherSlot)
def block_slot(
    id: Annotated[int, Path(gt=0, le=2_147_483_647)],
    teacher: CurrentTeacher,
    session: DatabaseSession,
) -> TeacherSlot:
    slot = session.scalar(
        update(Slot)
        .where(Slot.id == id, Slot.teacher_id == teacher.id)
        .values(status="blocked")
        .returning(Slot)
    )
    if slot is None:
        raise HTTPException(status_code=404, detail="Slot not found")
    response = TeacherSlot.model_validate(slot)
    session.commit()
    return response
