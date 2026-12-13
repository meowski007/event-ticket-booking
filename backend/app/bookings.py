from datetime import datetime
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import DateTime, ForeignKey, Integer, Numeric, String, update
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.auth import User, get_current_user
from app.clock import Clock, get_clock
from app.database import Base, get_db
from app.events import Event
from app.main_errors import AppError


class Booking(Base):
    __tablename__ = "bookings"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    tickets: Mapped[int] = mapped_column(Integer)
    total_price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    booked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="confirmed")


class BookingCreate(BaseModel):
    event_id: StrictInt = Field(ge=1)
    tickets: StrictInt = Field(ge=1)


class BookingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    tickets: int
    total_price: Decimal
    booked_at: datetime
    status: str


bookings_router = APIRouter(prefix="/api/bookings", tags=["bookings"])


@bookings_router.post("", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> Booking:
    now = clock()
    event = db.get(Event, payload.event_id)
    if event is None:
        raise AppError(404, "event_not_found", f"Event {payload.event_id} not found")
    if event.starts_at <= now:
        raise AppError(409, "event_started", "Event has already started")

    # Single conditional UPDATE prevents overselling under concurrent requests.
    updated_event = db.scalar(
        update(Event)
        .where(Event.id == payload.event_id, Event.seats_available >= payload.tickets)
        .values(seats_available=Event.seats_available - payload.tickets)
        .returning(Event)
    )
    if updated_event is None:
        raise AppError(409, "insufficient_seats", "Not enough seats available")

    booking = Booking(
        user_id=current_user.id,
        event_id=updated_event.id,
        tickets=payload.tickets,
        total_price=updated_event.ticket_price * payload.tickets,
        booked_at=now,
        status="confirmed",
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)
    return booking
