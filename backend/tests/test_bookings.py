from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier, Event
from time import monotonic, sleep

import pytest
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_engine
from app.main import app
from app.models import Booking, Slot, Teacher
from app.routers import teacher as teacher_router
from app.routers.public import get_booking_clock, get_utc_now
from app.services import booking as booking_service
from test_first_stage import client, register_and_login, registration


NOW = datetime(2026, 12, 1, 21, tzinfo=timezone.utc)
PERIOD = {"date_from": "2026-12-03", "date_to": "2026-12-03"}
BOOKINGS = "/api/public/bookings"
TEACHER_BOOKINGS = "/api/teacher/bookings"


@pytest.fixture
def teacher(client, registration, monkeypatch):
    monkeypatch.setitem(app.dependency_overrides, get_utc_now, lambda: NOW)
    monkeypatch.setitem(app.dependency_overrides, get_booking_clock, lambda: lambda: NOW)
    headers = register_and_login(client, registration)
    teacher_id = client.get("/api/teacher/me", headers=headers).json()["id"]
    yield teacher_id, headers
    with Session(get_engine()) as session, session.begin():
        delete_bookings(session, teacher_id)


def delete_bookings(session, teacher_id):
    slot_ids = select(Slot.id).where(Slot.teacher_id == teacher_id)
    session.execute(delete(Booking).where(Booking.slot_id.in_(slot_ids)))


def add_slot(teacher_id, starts_at, status="open"):
    with Session(get_engine()) as session, session.begin():
        slot = Slot(
            teacher_id=teacher_id, starts_at=starts_at,
            ends_at=starts_at + timedelta(hours=1), status=status,
        )
        session.add(slot)
        session.flush()
        return slot.id


def body(slot_id, email="Student@example.com"):
    return {"slot_id": slot_id, "first_name": "Anna", "last_name": "Doe", "email": email}


def test_booking_boundary_public_visibility_and_teacher_isolation(client, registration, teacher):
    teacher_id, headers = teacher
    cutoff = NOW + timedelta(hours=24)
    slot_id = add_slot(teacher_id, cutoff)
    too_soon = add_slot(teacher_id, cutoff - timedelta(microseconds=1))
    blocked = add_slot(teacher_id, cutoff + timedelta(hours=1), "blocked")
    public_path = f"/api/public/teachers/{registration['public_slug']}/slots"
    assert [slot["id"] for slot in client.get(public_path, params=PERIOD).json()] == [slot_id]

    response = client.post(BOOKINGS, json=body(slot_id))
    assert response.status_code == 201, response.text
    booking = response.json()
    cancel_token = booking.pop("cancel_token")
    assert cancel_token
    assert booking == {
        "id": booking["id"], "slot_id": slot_id, "status": "booked",
        "starts_at": booking["starts_at"], "ends_at": booking["ends_at"],
    }
    assert datetime.fromisoformat(booking["starts_at"]) == cutoff
    assert datetime.fromisoformat(booking["ends_at"]) == cutoff + timedelta(hours=1)
    assert client.get(public_path, params=PERIOD).json() == []
    slots = client.get("/api/teacher/slots", params=PERIOD, headers=headers).json()
    assert [(slot["status"], slot["is_booked"]) for slot in slots] == [("open", True), ("blocked", False)]

    for invalid_id, status, code in (
        (slot_id, 409, "SLOT_ALREADY_BOOKED"),
        (too_soon, 400, "BOOKING_TOO_LATE"),
        (blocked, 409, "SLOT_BLOCKED"),
    ):
        invalid = client.post(BOOKINGS, json=body(invalid_id))
        assert invalid.status_code == status
        assert invalid.json()["detail"]["code"] == code
    assert client.post(BOOKINGS, json=body(2_147_483_647)).status_code == 404
    assert client.post(BOOKINGS, json=body(slot_id, "invalid")).status_code == 422
    block = client.patch(f"/api/teacher/slots/{slot_id}/block", headers=headers)
    assert block.status_code == 409
    assert block.json()["detail"]["code"] == "SLOT_ALREADY_BOOKED"

    assert client.get(TEACHER_BOOKINGS, params=PERIOD).status_code == 401
    listed = client.get(TEACHER_BOOKINGS, params=PERIOD, headers=headers)
    assert listed.status_code == 200
    assert listed.json() == [booking | {key: value for key, value in body(slot_id).items() if key != "slot_id"}]
    previous_day = {"date_from": "2026-12-02", "date_to": "2026-12-02"}
    assert client.get(TEACHER_BOOKINGS, params=previous_day, headers=headers).json() == []
    assert client.get(TEACHER_BOOKINGS, headers=headers).status_code == 422

    other_data = registration | {
        "public_slug": "other-" + registration["public_slug"],
        "email": "other-" + registration["email"],
    }
    other_headers = register_and_login(client, other_data)
    other_id = client.get("/api/teacher/me", headers=other_headers).json()["id"]
    try:
        assert client.get(TEACHER_BOOKINGS, params=PERIOD, headers=other_headers).json() == []
        other_slot = add_slot(other_id, cutoff)
        assert client.post(BOOKINGS, json=body(other_slot)).status_code == 201
    finally:
        with Session(get_engine()) as session, session.begin():
            delete_bookings(session, other_id)
            session.execute(delete(Slot).where(Slot.teacher_id == other_id))
            session.execute(delete(Teacher).where(Teacher.id == other_id))


def test_past_and_inactive_bookings_do_not_prevent_a_new_booking(client, teacher):
    teacher_id, _ = teacher
    past = add_slot(teacher_id, NOW - timedelta(hours=2))
    future = add_slot(teacher_id, NOW + timedelta(hours=24))
    values = body(future, "student@example.com") | {"normalized_email": "student@example.com"}
    with Session(get_engine()) as session, session.begin():
        session.add(Booking(**(values | {"slot_id": past})))
        session.add(Booking(**values, status="cancelled"))
    response = client.post(BOOKINGS, json=body(future))
    assert response.status_code == 201, response.text
    with Session(get_engine()) as session, pytest.raises(IntegrityError) as failure:
        session.add(Booking(**values))
        session.flush()
    assert failure.value.orig.diag.constraint_name == "uq_bookings_active_slot"


@pytest.fixture
def concurrent_requests(monkeypatch):
    barrier = Barrier(2, timeout=10)
    backend_pids = []
    lock = booking_service.lock_schedule

    def meet_before_lock(session, teacher_id):
        backend_pids.append(session.scalar(text("SELECT pg_backend_pid()")))
        barrier.wait()
        lock(session, teacher_id)

    def run(first, second):
        with monkeypatch.context() as patch, ThreadPoolExecutor(max_workers=2) as pool:
            patch.setattr(booking_service, "lock_schedule", meet_before_lock)
            first_result = pool.submit(first)
            second_result = pool.submit(second)
            results = (first_result.result(), second_result.result())
        assert len(set(backend_pids)) == 2
        return results

    return run


@pytest.mark.parametrize("same_slot", [True, False])
def test_concurrent_bookings(client, teacher, concurrent_requests, same_slot):
    teacher_id, _ = teacher
    first = add_slot(teacher_id, NOW + timedelta(hours=24))
    second = first if same_slot else add_slot(teacher_id, NOW + timedelta(hours=25))
    second_email = "another@example.com" if same_slot else "  sTuDeNt@EXAMPLE.COM  "
    responses = concurrent_requests(
        lambda: client.post(BOOKINGS, json=body(first)),
        lambda: client.post(BOOKINGS, json=body(second, second_email)),
    )
    created, rejected = sorted(responses, key=lambda response: response.status_code)
    assert [created.status_code, rejected.status_code] == [201, 409]
    expected_code = "SLOT_ALREADY_BOOKED" if same_slot else "ACTIVE_BOOKING_EXISTS"
    assert rejected.json()["detail"]["code"] == expected_code
    with Session(get_engine()) as session:
        assert session.scalars(select(Booking.id).where(Booking.slot_id.in_((first, second)))).all() == [
            created.json()["id"]
        ]


@pytest.mark.parametrize("booking_wins", [True, False])
def test_concurrent_booking_and_block(client, teacher, monkeypatch, booking_wins):
    teacher_id, headers = teacher
    slot_id = add_slot(teacher_id, NOW + timedelta(hours=24))
    winner_locked = Event()
    waiter_ready = Event()
    pids = {}
    lock = booking_service.lock_slot

    def lock_first(session, teacher_id, slot_id):
        slot = lock(session, teacher_id, slot_id)
        pids["winner"] = session.scalar(text("SELECT pg_backend_pid()"))
        winner_locked.set()
        assert waiter_ready.wait(timeout=10)
        deadline = monotonic() + 10
        while monotonic() < deadline:
            blockers = session.scalar(
                text("SELECT pg_blocking_pids(:pid)"), {"pid": pids["waiter"]}
            )
            if pids["winner"] in blockers:
                return slot
            sleep(0.01)
        pytest.fail("The competing PostgreSQL connection did not wait on the winner")

    def lock_second(session, teacher_id, slot_id):
        pids["waiter"] = session.scalar(text("SELECT pg_backend_pid()"))
        assert winner_locked.wait(timeout=10)
        waiter_ready.set()
        return lock(session, teacher_id, slot_id)

    monkeypatch.setattr(booking_service, "lock_slot", lock_first if booking_wins else lock_second)
    monkeypatch.setattr(teacher_router, "lock_slot", lock_second if booking_wins else lock_first)
    with ThreadPoolExecutor(max_workers=2) as pool:
        booking_result = pool.submit(client.post, BOOKINGS, json=body(slot_id))
        block_result = pool.submit(client.patch, f"/api/teacher/slots/{slot_id}/block", headers=headers)
        booked, blocked = booking_result.result(), block_result.result()
    assert pids["winner"] != pids["waiter"]
    with Session(get_engine()) as session:
        slot = session.get(Slot, slot_id)
        active = session.scalar(select(Booking).where(Booking.slot_id == slot_id, Booking.status == "booked"))
        if booking_wins:
            assert (booked.status_code, blocked.status_code) == (201, 409)
            assert blocked.json()["detail"]["code"] == "SLOT_ALREADY_BOOKED"
            assert slot.status == "open" and active.id == booked.json()["id"]
        else:
            assert (booked.status_code, blocked.status_code) == (409, 200)
            assert booked.json()["detail"]["code"] == "SLOT_BLOCKED"
            assert slot.status == "blocked" and active is None
