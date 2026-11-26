from datetime import datetime

from pydantic import BaseModel, EmailStr, Field

from app.models.booking import BookingStatus
from app.schemas.auth import TeacherName


class BookingRequest(BaseModel):
    slot_id: int = Field(strict=True, gt=0, le=2_147_483_647)
    first_name: TeacherName
    last_name: TeacherName
    email: EmailStr = Field(max_length=254)


class PublicBooking(BaseModel):
    id: int
    slot_id: int
    status: BookingStatus
    starts_at: datetime
    ends_at: datetime


class TeacherBooking(PublicBooking):
    first_name: str
    last_name: str
    email: str
