from collections.abc import Generator
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.auth import User, create_access_token, hash_password
from app.clock import get_clock
from app.config import settings
from app.database import Base, get_db
from app.main import app

DEFAULT_NOW = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)


@pytest.fixture(scope="session")
def test_engine():
    engine = create_engine(settings.test_database_url, pool_pre_ping=True)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture()
def db_session(test_engine) -> Generator[Session, None, None]:
    connection = test_engine.connect()
    outer_tx = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        outer_tx.rollback()
        connection.close()


@pytest.fixture()
def clock_now() -> datetime:
    return DEFAULT_NOW


@pytest.fixture()
def client(db_session: Session, clock_now: datetime) -> Generator[TestClient, None, None]:
    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_clock] = lambda: (lambda: clock_now)
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def customer_user(db_session: Session, clock_now: datetime) -> User:
    user = User(
        email="customer@example.com",
        name="Customer",
        password_hash=hash_password("secret-password"),
        role="customer",
        created_at=clock_now,
    )
    db_session.add(user)
    db_session.flush()
    return user


@pytest.fixture()
def admin_user(db_session: Session, clock_now: datetime) -> User:
    user = User(
        email="admin@example.com",
        name="Admin",
        password_hash=hash_password("secret-password"),
        role="admin",
        created_at=clock_now,
    )
    db_session.add(user)
    db_session.flush()
    return user


@pytest.fixture()
def customer_headers(customer_user: User, clock_now: datetime) -> dict[str, str]:
    token = create_access_token(customer_user, clock_now)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def admin_headers(admin_user: User, clock_now: datetime) -> dict[str, str]:
    token = create_access_token(admin_user, clock_now)
    return {"Authorization": f"Bearer {token}"}
