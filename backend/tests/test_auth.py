from typing import Annotated

import jwt
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

import app.auth as auth_module
from app.clock import utc_now
from app.config import settings
from app.database import get_db
from app.main import create_app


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


def test_login_returns_jwt_and_rejects_bad_credentials_ambiguously(
    client: TestClient,
) -> None:
    client.post(
        "/api/auth/register",
        json={"email": "bob@example.com", "name": "Bob", "password": "secret-password"},
    )

    ok = client.post(
        "/api/auth/login",
        json={"email": "bob@example.com", "password": "secret-password"},
    )
    assert ok.status_code == 200
    data = ok.json()
    assert data["token_type"] == "bearer"
    claims = jwt.decode(
        data["access_token"],
        settings.jwt_secret,
        algorithms=[settings.jwt_algorithm],
        options={"verify_exp": False, "verify_iat": False},
    )
    assert claims["role"] == "customer"
    assert claims["sub"]

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "bob@example.com", "password": "wrong-password"},
    )
    unknown_email = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "wrong-password"},
    )
    assert wrong_pw.status_code == 401
    assert unknown_email.status_code == 401
    assert wrong_pw.json() == unknown_email.json()
    assert wrong_pw.json()["error"]["code"] == "invalid_credentials"


def test_current_user_requires_valid_bearer_token(client: TestClient) -> None:
    missing = client.get("/api/auth/me")
    assert missing.status_code == 401

    invalid = client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-token"})
    assert invalid.status_code == 401

    client.post(
        "/api/auth/register",
        json={"email": "carol@example.com", "name": "Carol", "password": "secret-password"},
    )
    login = client.post(
        "/api/auth/login",
        json={"email": "carol@example.com", "password": "secret-password"},
    )
    token = login.json()["access_token"]

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "carol@example.com"
    assert me.json()["role"] == "customer"


def test_admin_guard_rejects_non_admin_with_403(db_session: Session) -> None:
    require_admin = getattr(auth_module, "require_admin", None)
    assert require_admin is not None, "require_admin dependency is missing"

    local_app = create_app()
    local_app.dependency_overrides[get_db] = lambda: db_session

    @local_app.get("/_test-admin")
    def _admin_only(
        _admin: Annotated[auth_module.User, Depends(require_admin)],
    ) -> dict[str, bool]:
        return {"ok": True}

    customer = auth_module.User(
        email="customer@example.com",
        name="Customer",
        password_hash=auth_module.hash_password("secret-password"),
        role="customer",
        created_at=utc_now(),
    )
    admin = auth_module.User(
        email="admin@example.com",
        name="Admin",
        password_hash=auth_module.hash_password("secret-password"),
        role="admin",
        created_at=utc_now(),
    )
    db_session.add_all([customer, admin])
    db_session.flush()

    with TestClient(local_app) as local_client:
        customer_token = local_client.post(
            "/api/auth/login",
            json={"email": "customer@example.com", "password": "secret-password"},
        ).json()["access_token"]
        admin_token = local_client.post(
            "/api/auth/login",
            json={"email": "admin@example.com", "password": "secret-password"},
        ).json()["access_token"]

        forbidden = local_client.get(
            "/_test-admin",
            headers={"Authorization": f"Bearer {customer_token}"},
        )
        assert forbidden.status_code == 403
        assert forbidden.json()["error"]["code"] == "forbidden"

        allowed = local_client.get(
            "/_test-admin",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert allowed.status_code == 200
        assert allowed.json() == {"ok": True}
