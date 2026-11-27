from datetime import timedelta
from hashlib import sha256

import pytest
from sqlalchemy.orm import Session

from app.database import get_engine
from app.main import app
from app.models import Booking, Slot
from app.routers.public import get_booking_clock, get_utc_now
from test_bookings import (
    BOOKINGS,
    NOW,
    PERIOD,
    TEACHER_BOOKINGS,
    add_slot,
    body,
    client,
    concurrent_requests,
    registration,
    teacher,
)


CANCEL = f"{BOOKINGS}/cancel"


@pytest.mark.parametrize(
    ("remaining_seconds", "http_status", "slot_status", "is_booked"),
    [
        (24 * 3600 + 1, 200, "open", False),
        (24 * 3600, 200, "open", False),
        (24 * 3600 - 1, 200, "blocked", False),
        (5 * 3600 + 1, 200, "blocked", False),
        (5 * 3600, 200, "blocked", False),
        (5 * 3600 - 1, 400, "open", True),
    ],
)
def test_cancellation_boundaries(
    client, registration, teacher, monkeypatch, remaining_seconds, http_status, slot_status, is_booked,
):
    teacher_id, headers = teacher
    starts_at = NOW + timedelta(hours=25)
    slot_id = add_slot(teacher_id, starts_at)
    public_slots = f"/api/public/teachers/{registration['public_slug']}/slots"
    assert [slot["id"] for slot in client.get(public_slots, params=PERIOD).json()] == [slot_id]

    created = client.post(BOOKINGS, json=body(slot_id))
    assert created.status_code == 201, created.text
    details = created.json()
    booking_id, token = details["id"], details["cancel_token"]
    with Session(get_engine()) as session:
        stored = session.get(Booking, booking_id)
        assert stored.cancel_token_hash == sha256(token.encode("utf-8")).hexdigest()
        assert stored.cancel_token_hash != token
        assert stored.cancelled_at is None

    now = starts_at - timedelta(seconds=remaining_seconds)
    monkeypatch.setitem(app.dependency_overrides, get_booking_clock, lambda: lambda: now)
    monkeypatch.setitem(app.dependency_overrides, get_utc_now, lambda: now)
    assert client.get(public_slots, params=PERIOD).json() == []

    result = client.post(CANCEL, json={"token": token})
    assert result.status_code == http_status, result.text
    if http_status == 200:
        assert result.json() == {"id": booking_id, "status": "cancelled"}
    else:
        assert result.json()["detail"]["code"] == "CANCELLATION_TOO_LATE"

    history = client.get(TEACHER_BOOKINGS, params=PERIOD, headers=headers)
    assert history.status_code == 200, history.text
    expected_status = "booked" if is_booked else "cancelled"
    assert history.json() == [{
        "id": booking_id, "slot_id": slot_id, "status": expected_status,
        "starts_at": details["starts_at"], "ends_at": details["ends_at"],
        "first_name": "Anna", "last_name": "Doe", "email": "Student@example.com",
    }]
    teacher_slots = client.get("/api/teacher/slots", params=PERIOD, headers=headers)
    assert teacher_slots.status_code == 200, teacher_slots.text
    assert [(slot["status"], slot["is_booked"]) for slot in teacher_slots.json()] == [(slot_status, is_booked)]
    public_ids = [slot["id"] for slot in client.get(public_slots, params=PERIOD).json()]
    assert public_ids == ([slot_id] if slot_status == "open" and not is_booked else [])
    with Session(get_engine()) as session:
        stored = session.get(Booking, booking_id)
        assert stored.status == expected_status
        assert stored.cancelled_at == (None if is_booked else now)
        assert session.get(Slot, slot_id).status == slot_status


def test_invalid_token_and_concurrent_retry(client, teacher, concurrent_requests):
    teacher_id, _ = teacher
    slot_id = add_slot(teacher_id, NOW + timedelta(hours=25))
    created = client.post(BOOKINGS, json=body(slot_id))
    assert created.status_code == 201, created.text
    booking_id = created.json()["id"]
    token = created.json()["cancel_token"]
    invalid = client.post(CANCEL, json={"token": token + "a"})
    assert invalid.status_code == 404
    assert invalid.json()["detail"]["code"] == "CANCEL_TOKEN_INVALID"
    assert client.get(CANCEL, params={"token": token}).status_code == 405
    assert client.post(CANCEL, json={"token": ""}).status_code == 422
    with Session(get_engine()) as session:
        assert session.get(Booking, booking_id).status == "booked"

    def cancel():
        return client.post(CANCEL, json={"token": token})

    completed, rejected = sorted(concurrent_requests(cancel, cancel), key=lambda result: result.status_code)
    assert completed.status_code == 200
    assert completed.json() == {"id": booking_id, "status": "cancelled"}
    assert rejected.status_code == 409
    assert rejected.json()["detail"]["code"] == "BOOKING_ALREADY_CANCELLED"


def test_old_token_cannot_cancel_replacement(client, teacher):
    teacher_id, _ = teacher
    slot_id = add_slot(teacher_id, NOW + timedelta(hours=25))
    created = client.post(BOOKINGS, json=body(slot_id))
    assert created.status_code == 201, created.text
    booking_id = created.json()["id"]
    token = created.json()["cancel_token"]
    assert client.post(CANCEL, json={"token": token}).status_code == 200
    replacement = client.post(BOOKINGS, json=body(slot_id))
    assert replacement.status_code == 201, replacement.text
    assert replacement.json()["cancel_token"] != token
    assert client.post(CANCEL, json={"token": token}).status_code == 409
    with Session(get_engine()) as session:
        assert session.get(Booking, booking_id).status == "cancelled"
        assert session.get(Booking, replacement.json()["id"]).status == "booked"
