from collections import defaultdict
from collections.abc import Iterator
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import Date, cast, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Slot, Teacher, WeeklyRule


def validate_query_period(date_from: date, date_to: date) -> None:
    if date_from > date_to:
        raise HTTPException(
            status_code=422,
            detail=[{
                "loc": ["query", "date_to"],
                "msg": "date_to must be on or after date_from",
                "type": "value_error",
            }],
        )


def slots_in_period(teacher: Teacher, date_from: date, date_to: date):
    local_start_date = cast(func.timezone(teacher.timezone, Slot.starts_at), Date)
    return (
        select(Slot)
        .where(
            Slot.teacher_id == teacher.id,
            local_start_date.between(date_from, date_to),
        )
        .order_by(Slot.starts_at, Slot.id)
    )


def lock_schedule(session: Session, teacher_id: int) -> None:
    # Rule replacement and generation must never see or commit half a template.
    session.execute(select(Teacher.id).where(Teacher.id == teacher_id).with_for_update())


def read_weekly_rules(session: Session, teacher_id: int) -> list[WeeklyRule]:
    return list(session.scalars(
        select(WeeklyRule)
        .where(WeeklyRule.teacher_id == teacher_id)
        .order_by(WeeklyRule.weekday, WeeklyRule.start_time, WeeklyRule.id)
    ))


def generate_slots(
    session: Session, teacher: Teacher, date_from: date, date_to: date
) -> int:
    lock_schedule(session, teacher.id)
    rules = read_weekly_rules(session, teacher.id)
    if not rules:
        return 0

    candidates = candidate_intervals(rules, ZoneInfo(teacher.timezone), date_from, date_to)
    count = 0
    batch = []
    for starts_at, ends_at in candidates:
        batch.append({"teacher_id": teacher.id, "starts_at": starts_at, "ends_at": ends_at})
        if len(batch) == 1000:
            count += save_batch(session, batch)
            batch.clear()
    if batch:
        count += save_batch(session, batch)
    return count


def save_batch(session: Session, batch: list[dict]) -> int:
    statement = (
        insert(Slot).values(batch)
        .on_conflict_do_nothing(constraint="uq_slots_interval")
        .returning(Slot.id)
    )
    return len(session.scalars(statement).all())


def candidate_intervals(
    rules: list[WeeklyRule], zone: ZoneInfo, date_from: date, date_to: date
) -> Iterator[tuple[datetime, datetime]]:
    rules_by_weekday = defaultdict(list)
    for rule in rules:
        rules_by_weekday[rule.weekday].append(rule)

    for ordinal in range(date_from.toordinal(), date_to.toordinal() + 1):
        day = date.fromordinal(ordinal)
        for rule in rules_by_weekday.get(day.weekday(), ()):
            wall_start = datetime.combine(day, rule.start_time)
            wall_end = datetime.combine(day, rule.end_time)
            rule_length = wall_end - wall_start
            if rule.duration_minutes > rule_length // timedelta(minutes=1):
                continue
            duration = timedelta(minutes=rule.duration_minutes)
            while wall_end - wall_start >= duration:
                next_start = wall_start + duration
                start = unique_utc_time(wall_start, zone)
                end = unique_utc_time(next_start, zone)
                if start is not None and end is not None and end - start == duration:
                    yield start, end
                wall_start = next_start


def unique_utc_time(wall_time: datetime, zone: ZoneInfo) -> datetime | None:
    first = wall_time.replace(tzinfo=zone, fold=0)
    second = wall_time.replace(tzinfo=zone, fold=1)
    if first.utcoffset() != second.utcoffset():
        # Gaps and ambiguous wall times lack exactly one mapping to UTC.
        return None
    try:
        return first.astimezone(timezone.utc)
    except OverflowError:
        return None
