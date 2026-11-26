import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.security import PASSWORD_HASH
from app.database import get_engine
from app.main import app
from app.models import Slot, Teacher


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
