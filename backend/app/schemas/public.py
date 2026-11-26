from datetime import datetime

from pydantic import BaseModel, ConfigDict


class PublicTeacherProfile(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    first_name: str
    last_name: str
    public_slug: str
    timezone: str


class PublicSlot(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    starts_at: datetime
    ends_at: datetime
