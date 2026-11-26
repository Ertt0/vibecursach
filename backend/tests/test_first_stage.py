import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta, timezone
from threading import Barrier
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.security import PASSWORD_HASH
from app.database import get_engine
from app.main import app
from app.models import Slot, Teacher, WeeklyRule
from app.routers.public import get_utc_now
from app.services.schedule import candidate_intervals


@pytest.fixture
def client():
    if not os.environ.get("DATABASE_URL"):
        pytest.skip("Set DATABASE_URL explicitly to a migrated test PostgreSQL database")
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def registration(client):
    suffix = uuid4().hex
    data = {
        "first_name": "Пётр",
        "last_name": "Петров",
        "email": f"petrov-{suffix}@example.com",
        "password": "example-password",
        "public_slug": f"petrov-{suffix}",
        "timezone": "Europe/Moscow",
    }
    yield data
    with Session(get_engine()) as session:
        teacher_id = select(Teacher.id).where(Teacher.email == data["email"]).scalar_subquery()
        session.execute(delete(WeeklyRule).where(WeeklyRule.teacher_id == teacher_id))
        session.execute(delete(Slot).where(Slot.teacher_id == teacher_id))
        session.execute(delete(Teacher).where(Teacher.email == data["email"]))
        session.commit()


def test_registration_and_login(client, registration):
    created = client.post("/api/auth/register", json=registration)
    assert created.status_code == 201, created.text
    profile = created.json()
    assert profile == {
        "id": profile["id"],
        "first_name": registration["first_name"],
        "last_name": registration["last_name"],
        "email": registration["email"],
        "public_slug": registration["public_slug"],
        "timezone": registration["timezone"],
    }
    with Session(get_engine()) as session:
        teacher = session.get(Teacher, profile["id"])
        assert teacher.password_hash != registration["password"]
        assert PASSWORD_HASH.verify(registration["password"], teacher.password_hash)

    duplicate_email = client.post(
        "/api/auth/register",
        json={
            **registration,
            "email": registration["email"].upper(),
            "public_slug": "another-" + registration["public_slug"],
        },
    )
    assert duplicate_email.status_code == 409
    assert duplicate_email.json()["detail"]["code"] == "EMAIL_ALREADY_EXISTS"
    duplicate_slug = client.post(
        "/api/auth/register", json={**registration, "email": "another-" + registration["email"]}
    )
    assert duplicate_slug.status_code == 409
    assert duplicate_slug.json()["detail"]["code"] == "SLUG_ALREADY_EXISTS"

    invalid_registration = client.post(
        "/api/auth/register", json={"password": registration["password"]}
    )
    assert invalid_registration.status_code == 422
    assert registration["password"] not in invalid_registration.text

    login_body = {"email": registration["email"].upper(), "password": registration["password"]}
    login = client.post("/api/auth/login", json=login_body)
    assert login.status_code == 200
    assert login.json()["token_type"] == "bearer"
    assert client.post("/api/auth/login", json={**login_body, "password": "wrong"}).status_code == 401

    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    authenticated = client.get("/api/teacher/me", headers=headers)
    assert authenticated.status_code == 200
    assert authenticated.json() == profile
    assert client.get("/api/teacher/me").status_code == 401
    assert client.get("/api/teacher/me", headers={"Authorization": "Bearer invalid"}).status_code == 401


def test_slot_constraints(client, registration):
    created = client.post("/api/auth/register", json=registration)
    assert created.status_code == 201, created.text
    starts_at = datetime.now(timezone.utc) + timedelta(days=1)
    values = {
        "teacher_id": created.json()["id"],
        "starts_at": starts_at,
        "ends_at": starts_at + timedelta(hours=1),
    }
    with Session(get_engine()) as session:
        slot = Slot(**values)
        session.add(slot)
        session.flush()
        assert session.scalar(select(Slot.status).where(Slot.id == slot.id)) == "open"

        for overrides, constraint in (
            ({}, "uq_slots_interval"),
            ({"ends_at": starts_at}, "ck_slots_time_order"),
            ({"status": "invalid"}, "ck_slots_status"),
            ({"teacher_id": -1}, "fk_slots_teacher"),
        ):
            with pytest.raises(IntegrityError) as failure, session.begin_nested():
                session.add(Slot(**(values | overrides)))
                session.flush()
            assert failure.value.orig.diag.constraint_name == constraint


def test_public_profile(client, registration):
    created = client.post("/api/auth/register", json=registration)
    assert created.status_code == 201, created.text
    path = f"/api/public/teachers/{registration['public_slug']}"

    profile = client.get(path)
    assert profile.status_code == 200
    assert profile.json() == {
        key: registration[key]
        for key in ("first_name", "last_name", "public_slug", "timezone")
    }
    missing = f"{path}-missing"
    assert client.get(missing).status_code == 404
    assert client.get(
        f"{missing}/slots", params={"date_from": "2026-12-02", "date_to": "2026-12-02"}
    ).status_code == 404


def test_public_slots(client, registration, monkeypatch):
    created = client.post("/api/auth/register", json=registration)
    assert created.status_code == 201, created.text
    teacher_id = created.json()["id"]
    path = f"/api/public/teachers/{registration['public_slug']}/slots"
    now = datetime(2026, 12, 1, 20, 30, tzinfo=timezone.utc)
    monkeypatch.setitem(app.dependency_overrides, get_utc_now, lambda: now)
    cutoff = now + timedelta(hours=24)
    next_local_day = cutoff + timedelta(minutes=30)

    with Session(get_engine()) as session, session.begin():
        slots = [
            Slot(
                teacher_id=teacher_id,
                starts_at=starts_at,
                ends_at=starts_at + timedelta(hours=1),
                status=status,
            )
            for starts_at, status in (
                (next_local_day + timedelta(hours=1), "open"),
                (next_local_day, "open"),
                (cutoff, "open"),
                (cutoff - timedelta(microseconds=1), "open"),
                (cutoff - timedelta(days=2), "open"),
                (next_local_day + timedelta(hours=2), "blocked"),
                (next_local_day + timedelta(days=1), "open"),
            )
        ]
        session.add_all(slots)
        session.flush()
        later_id, midnight_id, cutoff_id = [slot.id for slot in slots[:3]]

    response = client.get(path, params={"date_from": "2026-12-02", "date_to": "2026-12-03"})
    assert response.status_code == 200
    returned_slots = response.json()
    assert [slot["id"] for slot in returned_slots] == [cutoff_id, midnight_id, later_id]
    assert set(returned_slots[0]) == {"id", "starts_at", "ends_at"}
    assert type(returned_slots[0]["id"]) is int
    assert datetime.fromisoformat(returned_slots[0]["starts_at"]) == cutoff
    assert datetime.fromisoformat(returned_slots[0]["ends_at"]) == cutoff + timedelta(hours=1)

    last_date = client.get(path, params={"date_from": "2026-12-02", "date_to": "2026-12-02"})
    assert [slot["id"] for slot in last_date.json()] == [cutoff_id]

    empty = client.get(path, params={"date_from": "2026-12-01", "date_to": "2026-12-01"})
    assert empty.status_code == 200
    assert empty.json() == []


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"date_from": "2026-12-02"},
        {"date_from": "2026-12-02", "date_to": "2026-12-01"},
        {"date_from": "2026-02-31", "date_to": "2026-12-02"},
        {"date_from": "1764547200", "date_to": "2026-12-02"},
    ],
)
def test_public_slots_invalid_dates(client, registration, params):
    created = client.post("/api/auth/register", json=registration)
    assert created.status_code == 201, created.text
    path = f"/api/public/teachers/{registration['public_slug']}/slots"
    assert client.get(path, params=params).status_code == 422


def register_and_login(client, data):
    registration = client.post("/api/auth/register", json=data)
    assert registration.status_code == 201, registration.text
    login = client.post(
        "/api/auth/login",
        json={"email": data["email"], "password": data["password"]},
    )
    assert login.status_code == 200, login.text
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


@pytest.mark.parametrize(
    ("method", "path", "options"),
    [
        ("GET", "/api/teacher/schedule/rules", {}),
        ("POST", "/api/teacher/schedule/rules", {"json": {"rules": []}}),
        ("POST", "/api/teacher/slots/generate", {"json": {"date_from": "2026-12-07", "date_to": "2026-12-07"}}),
        ("GET", "/api/teacher/slots", {"params": {"date_from": "2026-12-07", "date_to": "2026-12-07"}}),
        ("PATCH", "/api/teacher/slots/1/block", {}),
    ],
)
def test_schedule_requires_authentication(client, method, path, options):
    assert client.request(method, path, **options).status_code == 401


def test_teacher_schedule_public_block_and_isolation(client, registration, monkeypatch):
    headers = register_and_login(client, registration)
    other_data = {
        **registration,
        "email": "other-" + registration["email"],
        "public_slug": "other-" + registration["public_slug"],
    }
    other_headers = register_and_login(client, other_data)
    monkeypatch.setitem(
        app.dependency_overrides,
        get_utc_now,
        lambda: datetime(2026, 12, 1, 0, tzinfo=timezone.utc),
    )
    rules_path = "/api/teacher/schedule/rules"
    public_path = f"/api/public/teachers/{registration['public_slug']}/slots"
    period = {"date_from": "2026-12-07", "date_to": "2026-12-08"}
    initial = {
        "rules": [{"weekday": 0, "start_time": "10:00", "end_time": "11:40", "duration_minutes": 45}]
    }
    try:
        assert client.get(rules_path, headers=headers).json() == {"rules": []}
        assert client.post(rules_path, headers=headers, json=initial).json() == initial
        assert client.get(rules_path, headers=headers).json() == initial
        assert client.get(rules_path, headers=other_headers).json() == {"rules": []}

        for changes in (
            {"weekday": 7},
            {"weekday": -1},
            {"weekday": True},
            {"start_time": "25:00"},
            {"end_time": "10:00"},
            {"duration_minutes": 0},
        ):
            invalid = {"rules": [initial["rules"][0], initial["rules"][0] | changes]}
            assert client.post(rules_path, headers=headers, json=invalid).status_code == 422
        assert client.get(rules_path, headers=headers).json() == initial

        generate_path = "/api/teacher/slots/generate"
        assert client.post(generate_path, headers=headers, json=period).json() == {"created_count": 2}
        assert client.post(generate_path, headers=headers, json=period).json() == {"created_count": 0}
        assert client.post(generate_path, headers=other_headers, json=period).json() == {"created_count": 0}

        slots_path = "/api/teacher/slots"
        slots = client.get(slots_path, headers=headers, params=period).json()
        assert len(slots) == 2
        assert all(slot["status"] == "open" and slot["is_booked"] is False for slot in slots)
        assert datetime.fromisoformat(slots[0]["starts_at"]) == datetime(
            2026, 12, 7, 7, tzinfo=timezone.utc
        )
        assert datetime.fromisoformat(slots[1]["ends_at"]) == datetime(
            2026, 12, 7, 8, 30, tzinfo=timezone.utc
        )
        assert client.get(slots_path, headers=other_headers, params=period).json() == []
        assert [slot["id"] for slot in client.get(public_path, params=period).json()] == [
            slot["id"] for slot in slots
        ]

        block_path = f"{slots_path}/{slots[0]['id']}/block"
        assert client.patch(block_path, headers=other_headers).status_code == 404
        assert client.patch(block_path, headers=headers).json() == (slots[0] | {"status": "blocked"})
        assert client.post(generate_path, headers=headers, json=period).json() == {"created_count": 0}
        assert client.get(slots_path, headers=headers, params=period).json()[0]["status"] == "blocked"
        assert [slot["id"] for slot in client.get(public_path, params=period).json()] == [slots[1]["id"]]

        replacement = {
            "rules": [{"weekday": 1, "start_time": "15:00", "end_time": "16:00", "duration_minutes": 60}]
        }
        assert client.post(rules_path, headers=headers, json=replacement).json() == replacement
        assert client.get(rules_path, headers=headers).json() == replacement
        assert client.post(generate_path, headers=headers, json=period).json() == {"created_count": 1}
        assert client.post(rules_path, headers=headers, json={"rules": []}).json() == {"rules": []}
        assert client.get(rules_path, headers=headers).json() == {"rules": []}
        assert client.post(generate_path, headers=headers, json=period).json() == {"created_count": 0}
        assert {slot["id"] for slot in slots} <= {
            slot["id"] for slot in client.get(slots_path, headers=headers, params=period).json()
        }
    finally:
        with Session(get_engine()) as session, session.begin():
            session.execute(delete(Teacher).where(Teacher.email == other_data["email"]))


def test_simultaneous_generation_does_not_duplicate_slots(client, registration):
    headers = register_and_login(client, registration)
    rule = {"weekday": 6, "start_time": "10:00", "end_time": "11:00", "duration_minutes": 30}
    saved = client.post("/api/teacher/schedule/rules", headers=headers, json={"rules": [rule]})
    assert saved.status_code == 200, saved.text
    period = {"date_from": "2026-12-06", "date_to": "2026-12-06"}
    start = Barrier(2, timeout=10)

    def generate_once():
        start.wait()
        response = client.post("/api/teacher/slots/generate", headers=headers, json=period)
        assert response.status_code == 200, response.text
        return response.json()["created_count"]

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = pool.submit(generate_once), pool.submit(generate_once)
        assert sorted((first.result(), second.result())) == [0, 2]

    listed = client.get("/api/teacher/slots", headers=headers, params=period)
    assert listed.status_code == 200, listed.text
    assert len(listed.json()) == 2


@pytest.mark.parametrize(
    ("day", "start_hour", "end_hour", "timezone_name"),
    [
        (date(2026, 3, 8), 1, 4, "America/New_York"),
        (date(2026, 11, 1), 0, 3, "America/New_York"),
        (date.max, 10, 11, "Europe/Moscow"),
    ],
)
def test_generation_handles_dst_and_max_date(day, start_hour, end_hour, timezone_name):
    rule = WeeklyRule(
        weekday=day.weekday(),
        start_time=time(start_hour),
        end_time=time(end_hour),
        duration_minutes=60,
    )
    assert list(candidate_intervals([rule], ZoneInfo(timezone_name), day, day)) == [
        (
            datetime.combine(day, time(7), tzinfo=timezone.utc),
            datetime.combine(day, time(8), tzinfo=timezone.utc),
        )
    ]
