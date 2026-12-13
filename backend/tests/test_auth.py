from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session


def test_register_creates_user_hashes_password_and_rejects_duplicate_email(
    client: TestClient, db_session: Session
) -> None:
    payload = {
        "email": "alice@example.com",
        "name": "Alice",
        "password": "correct-horse-battery",
    }

    first = client.post("/api/auth/register", json=payload)

    assert first.status_code == 201
    body = first.json()
    assert body["email"] == "alice@example.com"
    assert body["name"] == "Alice"
    assert body["role"] == "customer"
    assert "password" not in body
    assert "password_hash" not in body

    stored_hash = db_session.execute(
        text("SELECT password_hash FROM users WHERE email = :email"),
        {"email": "alice@example.com"},
    ).scalar_one()
    assert stored_hash != payload["password"]
    assert stored_hash.startswith("$2")

    duplicate = client.post("/api/auth/register", json=payload)
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "email_already_registered"
