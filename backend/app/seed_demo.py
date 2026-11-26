from datetime import datetime, time, timedelta
from secrets import token_urlsafe
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth.security import PASSWORD_HASH
from app.database import get_engine
from app.models import Slot, Teacher


DEMO_SLUG = "petrov"
DEMO_EMAIL = "petrov.demo@example.com"
DEMO_TIMEZONE = "Europe/Moscow"


def main() -> None:
    day = datetime.now(ZoneInfo(DEMO_TIMEZONE)).date() + timedelta(days=3)
    starts_at = datetime.combine(day, time(10), tzinfo=ZoneInfo(DEMO_TIMEZONE))
    with Session(get_engine()) as session, session.begin():
        teacher_id = session.scalar(
            insert(Teacher)
            .values(
                first_name="Пётр",
                last_name="Петров",
                email=DEMO_EMAIL,
                password_hash=PASSWORD_HASH.hash(token_urlsafe(32)),
                public_slug=DEMO_SLUG,
                timezone=DEMO_TIMEZONE,
            )
            .on_conflict_do_nothing()
            .returning(Teacher.id)
        )
        if teacher_id is None:
            teacher_id = session.scalar(
                select(Teacher.id).where(
                    Teacher.public_slug == DEMO_SLUG,
                    Teacher.email == DEMO_EMAIL,
                    Teacher.timezone == DEMO_TIMEZONE,
                )
            )
        if teacher_id is None:
            raise SystemExit("Demo email or slug is already in use. Use an empty test database.")

        session.execute(
            insert(Slot)
            .values(
                teacher_id=teacher_id,
                starts_at=starts_at,
                ends_at=starts_at + timedelta(hours=1),
                status="open",
            )
            .on_conflict_do_update(constraint="uq_slots_interval", set_={"status": "open"})
        )

    path = f"/api/public/teachers/{DEMO_SLUG}"
    print(path)
    print(f"{path}/slots?date_from={day}&date_to={day}")


if __name__ == "__main__":
    main()
