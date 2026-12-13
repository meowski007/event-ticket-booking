from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator
from sqlalchemy import DateTime, Integer, Numeric, String, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.auth import User, require_admin
from app.clock import Clock, get_clock
from app.database import Base, get_db
from app.main_errors import AppError

EventCategory = Literal["concert", "conference", "sports", "theatre"]


class Event(Base):
    __tablename__ = "events"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200))
    venue: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(32))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ticket_price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    seats_available: Mapped[int] = mapped_column(Integer)


def normalize_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        raise ValueError("Datetime must include timezone")
    return value.astimezone(UTC)


class EventPayload(BaseModel):
    event_code: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=200)
    venue: str = Field(min_length=1, max_length=200)
    category: EventCategory
    starts_at: datetime
    ticket_price: Decimal = Field(ge=Decimal("0.00"), max_digits=10, decimal_places=2)
    seats_available: StrictInt = Field(ge=0)

    @field_validator("starts_at")
    @classmethod
    def ensure_utc(cls, value: datetime) -> datetime:
        return normalize_utc(value)


class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_code: str
    name: str
    venue: str
    category: EventCategory
    starts_at: datetime
    ticket_price: Decimal
    seats_available: int


class AddSeatsRequest(BaseModel):
    seats: StrictInt = Field(ge=1)


events_router = APIRouter(prefix="/api/events", tags=["events"])


def _apply_payload(event: Event, payload: EventPayload) -> str:
    code = payload.event_code.strip()
    event.event_code = code
    event.name = payload.name.strip()
    event.venue = payload.venue.strip()
    event.category = payload.category
    event.starts_at = payload.starts_at
    event.ticket_price = payload.ticket_price
    event.seats_available = payload.seats_available
    return code


def _commit_unique_code(db: Session, event: Event, code: str) -> Event:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(409, "duplicate_event_code", f"Event code '{code}' already exists") from exc
    db.refresh(event)
    return event


@events_router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventPayload,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
) -> Event:
    code = payload.event_code.strip()
    if db.scalar(select(Event).where(Event.event_code == code)) is not None:
        raise AppError(409, "duplicate_event_code", f"Event code '{code}' already exists")

    event = Event()
    _apply_payload(event, payload)
    db.add(event)
    return _commit_unique_code(db, event, code)


@events_router.put("/{event_id}", response_model=EventResponse)
def update_event(
    event_id: int,
    payload: EventPayload,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
) -> Event:
    event = db.get(Event, event_id)
    if event is None:
        raise AppError(404, "event_not_found", f"Event {event_id} not found")

    code = payload.event_code.strip()
    conflict = db.scalar(select(Event).where(Event.event_code == code, Event.id != event_id))
    if conflict is not None:
        raise AppError(409, "duplicate_event_code", f"Event code '{code}' already exists")

    _apply_payload(event, payload)
    return _commit_unique_code(db, event, code)


@events_router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(
    event_id: int,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
) -> None:
    event = db.get(Event, event_id)
    if event is None:
        raise AppError(404, "event_not_found", f"Event {event_id} not found")
    db.delete(event)
    db.commit()


@events_router.post("/{event_id}/add-seats", response_model=EventResponse)
def add_seats(
    event_id: int,
    payload: AddSeatsRequest,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
) -> Event:
    stmt = (
        update(Event)
        .where(Event.id == event_id)
        .values(seats_available=Event.seats_available + payload.seats)
        .returning(Event)
    )
    updated = db.scalar(stmt)
    if updated is None:
        raise AppError(404, "event_not_found", f"Event {event_id} not found")
    db.commit()
    db.refresh(updated)
    return updated


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


@events_router.get("", response_model=list[EventResponse])
def list_events(
    db: Annotated[Session, Depends(get_db)],
    clock: Annotated[Clock, Depends(get_clock)],
    q: str | None = None,
    name: str | None = None,
    venue: str | None = None,
    category: EventCategory | None = None,
    starts_from: datetime | None = None,
    starts_to: datetime | None = None,
    min_price: Decimal | None = None,
    max_price: Decimal | None = None,
) -> list[Event]:
    now = clock()
    stmt = select(Event).where(Event.starts_at > now)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Event.name.ilike(pattern),
                Event.venue.ilike(pattern),
                Event.event_code.ilike(pattern),
            )
        )
    if name and name.strip():
        stmt = stmt.where(Event.name.ilike(f"%{name.strip()}%"))
    if venue and venue.strip():
        stmt = stmt.where(Event.venue.ilike(f"%{venue.strip()}%"))
    if category is not None:
        stmt = stmt.where(Event.category == category)
    if starts_from is not None:
        stmt = stmt.where(Event.starts_at >= _as_utc(starts_from))
    if starts_to is not None:
        stmt = stmt.where(Event.starts_at <= _as_utc(starts_to))
    if min_price is not None:
        stmt = stmt.where(Event.ticket_price >= min_price)
    if max_price is not None:
        stmt = stmt.where(Event.ticket_price <= max_price)
    stmt = stmt.order_by(Event.starts_at.asc())
    return list(db.scalars(stmt).all())
