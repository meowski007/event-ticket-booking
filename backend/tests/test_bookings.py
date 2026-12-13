from decimal import Decimal

from fastapi.testclient import TestClient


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
