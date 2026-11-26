import re
from datetime import date, time
from typing import Annotated, Literal

from fastapi import Query
from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    field_serializer,
    model_validator,
)
from typing_extensions import Self

from app.schemas.public import PublicSlot


def require_iso_date(value: object) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Use YYYY-MM-DD")
    return value


def parse_local_time(value: object) -> time:
    if isinstance(value, time) and value.tzinfo is None and value.second == value.microsecond == 0:
        return value
    if isinstance(value, str) and re.fullmatch(r"[0-9]{2}:[0-9]{2}", value):
        return time.fromisoformat(value)
    raise ValueError("Use a local time in HH:MM format")


IsoDate = Annotated[date, BeforeValidator(require_iso_date)]
DateQuery = Annotated[IsoDate, Query()]
LocalTime = Annotated[time, BeforeValidator(parse_local_time)]


class SlotPeriod(BaseModel):
    date_from: IsoDate
    date_to: IsoDate

    @model_validator(mode="after")
    def check_order(self) -> Self:
        if self.date_from > self.date_to:
            raise ValueError("date_to must be on or after date_from")
        return self


class WeeklyRuleFields(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    weekday: int = Field(strict=True, ge=0, le=6)
    start_time: LocalTime
    end_time: LocalTime
    duration_minutes: int = Field(strict=True, gt=0, le=2_147_483_647)

    @model_validator(mode="after")
    def check_time_order(self) -> Self:
        if self.start_time >= self.end_time:
            raise ValueError("end_time must be after start_time")
        return self

    @field_serializer("start_time", "end_time", when_used="json")
    def serialize_local_time(self, value: time) -> str:
        return value.strftime("%H:%M")


class WeeklySchedule(BaseModel):
    rules: list[WeeklyRuleFields]


class GenerationResult(BaseModel):
    created_count: int


class TeacherSlot(PublicSlot):
    status: Literal["open", "blocked"]
    is_booked: bool = False
