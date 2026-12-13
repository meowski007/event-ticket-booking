from decimal import Decimal

from fastapi.testclient import TestClient


def test_admin_creates_event_and_non_admin_gets_403(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    payload = {
        "event_code": "JAZZ-101",
        "name": "Midnight Jazz Quartet",
        "venue": "Blue Note Hall",
        "category": "concert",
        "starts_at": "2026-12-20T20:00:00Z",
        "ticket_price": "49.50",
        "seats_available": 120,
    }

    created = client.post("/api/events", json=payload, headers=admin_headers)
    assert created.status_code == 201
    body = created.json()
    assert isinstance(body["id"], int)
    assert body["event_code"] == "JAZZ-101"
    assert body["name"] == "Midnight Jazz Quartet"
    assert body["venue"] == "Blue Note Hall"
    assert body["category"] == "concert"
    assert Decimal(str(body["ticket_price"])) == Decimal("49.50")
    assert body["seats_available"] == 120

    forbidden = client.post(
        "/api/events",
        json={**payload, "event_code": "JAZZ-102"},
        headers=customer_headers,
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "forbidden"


def test_duplicate_event_code_on_create_gives_409(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    payload = {
        "event_code": "CONF-2026",
        "name": "Systems Summit",
        "venue": "Main Hall",
        "category": "conference",
        "starts_at": "2026-12-22T09:00:00Z",
        "ticket_price": "199.00",
        "seats_available": 200,
    }
    first = client.post("/api/events", json=payload, headers=admin_headers)
    assert first.status_code == 201

    duplicate = client.post(
        "/api/events",
        json={**payload, "name": "Other Event"},
        headers=admin_headers,
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "duplicate_event_code"
    assert "CONF-2026" in duplicate.json()["error"]["message"]


def test_duplicate_event_code_on_update_gives_409(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    first = client.post(
        "/api/events",
        json={
            "event_code": "EVT-1",
            "name": "Event One",
            "venue": "Hall A",
            "category": "concert",
            "starts_at": "2026-12-22T18:00:00Z",
            "ticket_price": "25.00",
            "seats_available": 50,
        },
        headers=admin_headers,
    ).json()
    second = client.post(
        "/api/events",
        json={
            "event_code": "EVT-2",
            "name": "Event Two",
            "venue": "Hall B",
            "category": "theatre",
            "starts_at": "2026-12-23T18:00:00Z",
            "ticket_price": "35.00",
            "seats_available": 40,
        },
        headers=admin_headers,
    ).json()

    conflict = client.put(
        f"/api/events/{second['id']}",
        json={
            "event_code": first["event_code"],
            "name": "Event Two",
            "venue": "Hall B",
            "category": "theatre",
            "starts_at": "2026-12-23T18:00:00Z",
            "ticket_price": "35.00",
            "seats_available": 40,
        },
        headers=admin_headers,
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "duplicate_event_code"


def test_list_events_returns_only_upcoming_ordered_by_starts_at(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    events = [
        ("PAST-1", "Past Show", "2026-12-15T11:59:00Z"),
        ("LATE-1", "Late Show", "2026-12-25T20:00:00Z"),
        ("SOON-1", "Soon Show", "2026-12-16T18:00:00Z"),
    ]
    for code, name, starts_at in events:
        resp = client.post(
            "/api/events",
            json={
                "event_code": code,
                "name": name,
                "venue": "Main Arena",
                "category": "concert",
                "starts_at": starts_at,
                "ticket_price": "50.00",
                "seats_available": 100,
            },
            headers=admin_headers,
        )
        assert resp.status_code == 201

    listing = client.get("/api/events")
    assert listing.status_code == 200
    codes = [item["event_code"] for item in listing.json()]
    assert codes == ["SOON-1", "LATE-1"]


def _seed_event(
    client: TestClient,
    admin_headers: dict[str, str],
    *,
    event_code: str,
    name: str,
    venue: str = "Main Hall",
    category: str = "concert",
    starts_at: str = "2026-12-20T20:00:00Z",
    ticket_price: str = "50.00",
    seats_available: int = 100,
) -> dict:
    resp = client.post(
        "/api/events",
        json={
            "event_code": event_code,
            "name": name,
            "venue": venue,
            "category": category,
            "starts_at": starts_at,
            "ticket_price": ticket_price,
            "seats_available": seats_available,
        },
        headers=admin_headers,
    )
    assert resp.status_code == 201
    return resp.json()


def test_search_events_by_partial_name(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    _seed_event(client, admin_headers, event_code="JAZZ-1", name="Midnight Jazz")
    _seed_event(client, admin_headers, event_code="ROCK-1", name="Arena Rock")

    resp = client.get("/api/events", params={"name": "jazz"})
    assert resp.status_code == 200
    assert [item["event_code"] for item in resp.json()] == ["JAZZ-1"]


def test_search_events_by_partial_venue(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    _seed_event(client, admin_headers, event_code="V1", name="Show A", venue="Blue Note Hall")
    _seed_event(client, admin_headers, event_code="V2", name="Show B", venue="City Stadium")

    resp = client.get("/api/events", params={"venue": "note"})
    assert resp.status_code == 200
    assert [item["event_code"] for item in resp.json()] == ["V1"]


def test_search_events_by_category(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    _seed_event(client, admin_headers, event_code="C1", name="Stage Play", category="theatre")
    _seed_event(client, admin_headers, event_code="C2", name="Cup Final", category="sports")

    resp = client.get("/api/events", params={"category": "theatre"})
    assert resp.status_code == 200
    assert [item["event_code"] for item in resp.json()] == ["C1"]


def test_search_events_by_date_range(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    _seed_event(
        client, admin_headers, event_code="D1", name="Early", starts_at="2026-12-16T10:00:00Z"
    )
    _seed_event(
        client, admin_headers, event_code="D2", name="Mid", starts_at="2026-12-20T10:00:00Z"
    )
    _seed_event(
        client, admin_headers, event_code="D3", name="Late", starts_at="2026-12-28T10:00:00Z"
    )

    resp = client.get(
        "/api/events",
        params={"starts_from": "2026-12-18T00:00:00Z", "starts_to": "2026-12-24T23:59:59Z"},
    )
    assert resp.status_code == 200
    assert [item["event_code"] for item in resp.json()] == ["D2"]


def test_search_events_by_price_range(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    _seed_event(client, admin_headers, event_code="P1", name="Cheap", ticket_price="15.00")
    _seed_event(client, admin_headers, event_code="P2", name="Mid", ticket_price="45.00")
    _seed_event(client, admin_headers, event_code="P3", name="VIP", ticket_price="120.00")

    resp = client.get("/api/events", params={"min_price": "20.00", "max_price": "60.00"})
    assert resp.status_code == 200
    assert [item["event_code"] for item in resp.json()] == ["P2"]


def test_search_events_combines_all_filters(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    _seed_event(
        client,
        admin_headers,
        event_code="MATCH",
        name="Winter Jazz Gala",
        venue="Symphony Hall",
        category="concert",
        starts_at="2026-12-21T19:00:00Z",
        ticket_price="75.00",
    )
    _seed_event(
        client,
        admin_headers,
        event_code="WRONG-CAT",
        name="Winter Jazz Talk",
        venue="Symphony Hall",
        category="conference",
        starts_at="2026-12-21T19:00:00Z",
        ticket_price="75.00",
    )
    _seed_event(
        client,
        admin_headers,
        event_code="WRONG-PRICE",
        name="Winter Jazz VIP",
        venue="Symphony Hall",
        category="concert",
        starts_at="2026-12-21T19:00:00Z",
        ticket_price="250.00",
    )

    resp = client.get(
        "/api/events",
        params={
            "name": "jazz",
            "venue": "symphony",
            "category": "concert",
            "starts_from": "2026-12-20T00:00:00Z",
            "starts_to": "2026-12-22T00:00:00Z",
            "min_price": "50.00",
            "max_price": "100.00",
        },
    )
    assert resp.status_code == 200
    assert [item["event_code"] for item in resp.json()] == ["MATCH"]


def test_admin_updates_event_and_returns_404_when_missing(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    created = _seed_event(client, admin_headers, event_code="UPD-1", name="Original")
    updated_payload = {
        "event_code": "UPD-1",
        "name": "Updated Show",
        "venue": "New Hall",
        "category": "theatre",
        "starts_at": "2026-12-24T19:30:00Z",
        "ticket_price": "88.00",
        "seats_available": 65,
    }

    forbidden = client.put(
        f"/api/events/{created['id']}", json=updated_payload, headers=customer_headers
    )
    assert forbidden.status_code == 403

    missing = client.put("/api/events/999999", json=updated_payload, headers=admin_headers)
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "event_not_found"

    ok = client.put(f"/api/events/{created['id']}", json=updated_payload, headers=admin_headers)
    assert ok.status_code == 200
    assert ok.json()["name"] == "Updated Show"
    assert ok.json()["venue"] == "New Hall"
    assert ok.json()["seats_available"] == 65


def test_admin_deletes_event_and_returns_404_when_missing(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    created = _seed_event(client, admin_headers, event_code="DEL-1", name="Delete Me")

    forbidden = client.delete(f"/api/events/{created['id']}", headers=customer_headers)
    assert forbidden.status_code == 403

    missing = client.delete("/api/events/999999", headers=admin_headers)
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "event_not_found"

    deleted = client.delete(f"/api/events/{created['id']}", headers=admin_headers)
    assert deleted.status_code == 204

    listing = client.get("/api/events")
    assert all(item["id"] != created["id"] for item in listing.json())


def test_admin_adds_seats_and_rejects_non_positive_integers(
    client: TestClient,
    admin_headers: dict[str, str],
    customer_headers: dict[str, str],
) -> None:
    created = _seed_event(
        client, admin_headers, event_code="SEAT-1", name="Seat Test", seats_available=10
    )

    forbidden = client.post(
        f"/api/events/{created['id']}/add-seats",
        json={"seats": 5},
        headers=customer_headers,
    )
    assert forbidden.status_code == 403

    missing = client.post(
        "/api/events/999999/add-seats",
        json={"seats": 5},
        headers=admin_headers,
    )
    assert missing.status_code == 404

    for bad_payload in [{"seats": 0}, {"seats": -3}, {"seats": 2.5}, {"seats": "4"}, {}]:
        bad = client.post(
            f"/api/events/{created['id']}/add-seats",
            json=bad_payload,
            headers=admin_headers,
        )
        assert bad.status_code == 422

    added = client.post(
        f"/api/events/{created['id']}/add-seats",
        json={"seats": 15},
        headers=admin_headers,
    )
    assert added.status_code == 200
    assert added.json()["seats_available"] == 25


def test_search_events_by_q_matches_name_or_venue(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    _seed_event(
        client, admin_headers, event_code="Q1", name="Acoustic Night", venue="Small Club"
    )
    _seed_event(
        client, admin_headers, event_code="Q2", name="Tech Expo", venue="Acoustic Arena"
    )
    _seed_event(
        client, admin_headers, event_code="Q3", name="Derby Match", venue="North Park"
    )

    resp = client.get("/api/events", params={"q": "acoustic"})
    assert resp.status_code == 200
    assert [item["event_code"] for item in resp.json()] == ["Q1", "Q2"]
