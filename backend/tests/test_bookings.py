import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import Engine, delete, select
from sqlalchemy.orm import Session, sessionmaker

from app.auth import User, create_access_token, hash_password
from app.bookings import Booking
from app.clock import get_clock
from app.database import get_db
from app.events import Event
from app.main import create_app


def _create_event(
    client: TestClient,
    admin_headers: dict[str, str],
    *,
    event_code: str = "BOOK-1",
    starts_at: str = "2026-12-20T20:00:00Z",
    ticket_price: str = "40.00",
    seats_available: int = 10,
) -> dict:
    resp = client.post(
        "/api/events",
        json={
            "event_code": event_code,
            "name": "Booking Show",
            "venue": "Civic Hall",
            "category": "concert",
            "starts_at": starts_at,
            "ticket_price": ticket_price,
            "seats_available": seats_available,
        },
        headers=admin_headers,
    )
    assert resp.status_code == 201
    return resp.json()


def test_valid_booking_creates_record_and_decreases_seats(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(client, admin_headers, ticket_price="45.00", seats_available=10)

    booking = client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 3},
        headers=customer_headers,
    )
    assert booking.status_code == 201
    body = booking.json()
    assert body["event_id"] == event["id"]
    assert body["tickets"] == 3
    assert Decimal(str(body["total_price"])) == Decimal("135.00")
    assert body["status"] == "confirmed"
    assert body["booked_at"]

    events_after = client.get("/api/events").json()
    matched = next(item for item in events_after if item["id"] == event["id"])
    assert matched["seats_available"] == 7


def test_booking_rejects_invalid_ticket_counts_without_changing_seats(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(client, admin_headers, event_code="INV-1", seats_available=8)

    invalid_payloads = [
        {"event_id": event["id"], "tickets": 0},
        {"event_id": event["id"], "tickets": -2},
        {"event_id": event["id"], "tickets": 2.5},
        {"event_id": event["id"], "tickets": "2"},
        {"event_id": event["id"]},
    ]
    for payload in invalid_payloads:
        resp = client.post("/api/bookings", json=payload, headers=customer_headers)
        assert resp.status_code == 422
        assert resp.json()["error"]["code"] == "validation_error"

        events_now = client.get("/api/events").json()
        current = next(item for item in events_now if item["id"] == event["id"])
        assert current["seats_available"] == 8


def test_booking_more_seats_than_available_is_rejected_and_seats_unchanged(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(client, admin_headers, event_code="CAP-1", seats_available=4)

    rejected = client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 5},
        headers=customer_headers,
    )
    assert rejected.status_code == 409
    assert rejected.json()["error"]["code"] == "insufficient_seats"

    events_now = client.get("/api/events").json()
    current = next(item for item in events_now if item["id"] == event["id"])
    assert current["seats_available"] == 4


def test_booking_already_started_event_is_rejected(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    past_event = _create_event(
        client,
        admin_headers,
        event_code="PAST-EVT",
        starts_at="2026-12-15T11:30:00Z",
        seats_available=10,
    )

    rejected = client.post(
        "/api/bookings",
        json={"event_id": past_event["id"], "tickets": 1},
        headers=customer_headers,
    )
    assert rejected.status_code == 409
    assert rejected.json()["error"]["code"] == "event_started"


def test_booking_keeps_price_at_booking_time_after_event_price_update(
    client: TestClient,
    db_session: Session,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(
        client, admin_headers, event_code="PRICE-1", ticket_price="40.00", seats_available=10
    )
    booking = client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 2},
        headers=customer_headers,
    ).json()
    assert Decimal(str(booking["total_price"])) == Decimal("80.00")

    updated = client.put(
        f"/api/events/{event['id']}",
        json={
            "event_code": event["event_code"],
            "name": event["name"],
            "venue": event["venue"],
            "category": event["category"],
            "starts_at": event["starts_at"],
            "ticket_price": "95.00",
            "seats_available": event["seats_available"] - 2,
        },
        headers=admin_headers,
    )
    assert updated.status_code == 200

    stored = db_session.get(Booking, booking["id"])
    assert stored is not None
    assert stored.total_price == Decimal("80.00")


def test_concurrent_bookings_for_last_seats_never_oversell(test_engine: Engine) -> None:
    now = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)
    SessionFactory = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)

    with SessionFactory() as setup_db:
        user = User(
            email="concurrent@example.com",
            name="Concurrent Buyer",
            password_hash=hash_password("secret-password"),
            role="customer",
            created_at=now,
        )
        event = Event(
            event_code="RACE-1",
            name="Sold Out Show",
            venue="Small Room",
            category="concert",
            starts_at=datetime(2026, 12, 20, 20, 0, tzinfo=UTC),
            ticket_price=Decimal("30.00"),
            seats_available=2,
        )
        setup_db.add_all([user, event])
        setup_db.commit()
        user_id = user.id
        event_id = event.id
        token = create_access_token(user, now)

    concurrent_app = create_app()

    def override_get_db():
        db = SessionFactory()
        try:
            yield db
        finally:
            db.close()

    concurrent_app.dependency_overrides[get_db] = override_get_db
    concurrent_app.dependency_overrides[get_clock] = lambda: (lambda: now)

    barrier = threading.Barrier(2)

    def attempt_book() -> int:
        with TestClient(concurrent_app) as thread_client:
            barrier.wait(timeout=5)
            resp = thread_client.post(
                "/api/bookings",
                json={"event_id": event_id, "tickets": 2},
                headers={"Authorization": f"Bearer {token}"},
            )
            return resp.status_code

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(lambda _: attempt_book(), range(2)))

        assert sorted(statuses) == [201, 409]

        with SessionFactory() as verify_db:
            final_event = verify_db.get(Event, event_id)
            assert final_event is not None
            assert final_event.seats_available == 0
            bookings = list(
                verify_db.scalars(select(Booking).where(Booking.event_id == event_id)).all()
            )
            assert len(bookings) == 1
            assert bookings[0].tickets == 2
    finally:
        with SessionFactory() as cleanup_db:
            cleanup_db.execute(delete(Booking).where(Booking.event_id == event_id))
            cleanup_db.execute(delete(Event).where(Event.id == event_id))
            cleanup_db.execute(delete(User).where(User.id == user_id))
            cleanup_db.commit()


def test_list_my_bookings_returns_only_caller_bookings(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(client, admin_headers, event_code="MINE-1", seats_available=20)
    mine = client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 2},
        headers=customer_headers,
    ).json()

    client.post(
        "/api/auth/register",
        json={"email": "other@example.com", "name": "Other", "password": "secret-password"},
    )
    other_token = client.post(
        "/api/auth/login",
        json={"email": "other@example.com", "password": "secret-password"},
    ).json()["access_token"]
    client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 3},
        headers={"Authorization": f"Bearer {other_token}"},
    )

    resp = client.get("/api/bookings/me", headers=customer_headers)
    assert resp.status_code == 200
    items = resp.json()
    assert [item["id"] for item in items] == [mine["id"]]
    assert items[0]["event_code"] == "MINE-1"
    assert items[0]["tickets"] == 2


def test_only_booking_owner_can_cancel(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(client, admin_headers, event_code="OWN-1", seats_available=10)
    booking = client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 2},
        headers=customer_headers,
    ).json()

    client.post(
        "/api/auth/register",
        json={"email": "stranger@example.com", "name": "Stranger", "password": "secret-password"},
    )
    stranger_token = client.post(
        "/api/auth/login",
        json={"email": "stranger@example.com", "password": "secret-password"},
    ).json()["access_token"]

    forbidden = client.post(
        f"/api/bookings/{booking['id']}/cancel",
        headers={"Authorization": f"Bearer {stranger_token}"},
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "forbidden"

    missing = client.post("/api/bookings/999999/cancel", headers=customer_headers)
    assert missing.status_code == 404

    cancelled = client.post(f"/api/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"


def test_cannot_cancel_booking_after_event_starts(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(
        client,
        admin_headers,
        event_code="LATE-CXL",
        starts_at="2026-12-15T12:30:00Z",
        seats_available=10,
    )
    booking = client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 2},
        headers=customer_headers,
    ).json()

    after_start = datetime(2026, 12, 15, 12, 30, tzinfo=UTC)
    client.app.dependency_overrides[get_clock] = lambda: (lambda: after_start)

    rejected = client.post(f"/api/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert rejected.status_code == 409
    assert rejected.json()["error"]["code"] == "event_started"


def test_cannot_cancel_booking_twice(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(client, admin_headers, event_code="TWICE-1", seats_available=10)
    booking = client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 2},
        headers=customer_headers,
    ).json()

    first = client.post(f"/api/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert first.status_code == 200

    second = client.post(f"/api/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "already_cancelled"


def test_cancel_returns_tickets_to_seats_available(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    event = _create_event(client, admin_headers, event_code="REFUND-1", seats_available=10)
    booking = client.post(
        "/api/bookings",
        json={"event_id": event["id"], "tickets": 4},
        headers=customer_headers,
    ).json()

    after_book = next(
        item for item in client.get("/api/events").json() if item["id"] == event["id"]
    )
    assert after_book["seats_available"] == 6

    cancelled = client.post(f"/api/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert cancelled.status_code == 200

    after_cancel = next(
        item for item in client.get("/api/events").json() if item["id"] == event["id"]
    )
    assert after_cancel["seats_available"] == 10
