from datetime import datetime
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import DateTime, ForeignKey, Integer, Numeric, String, select, update
from sqlalchemy.orm import Mapped, Session, mapped_column, relationship, selectinload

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

    event: Mapped[Event] = relationship()


class BookingCreate(BaseModel):
    event_id: StrictInt = Field(ge=1)
    tickets: StrictInt = Field(ge=1)


class BookingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    event_code: str
    event_name: str
    venue: str
    event_starts_at: datetime
    tickets: int
    total_price: Decimal
    booked_at: datetime
    status: str

    @classmethod
    def from_booking(cls, booking: Booking) -> "BookingResponse":
        return cls(
            id=booking.id,
            user_id=booking.user_id,
            event_id=booking.event_id,
            event_code=booking.event.event_code,
            event_name=booking.event.name,
            venue=booking.event.venue,
            event_starts_at=booking.event.starts_at,
            tickets=booking.tickets,
            total_price=booking.total_price,
            booked_at=booking.booked_at,
            status=booking.status,
        )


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
    return BookingResponse.from_booking(booking)


@bookings_router.get("/me", response_model=list[BookingResponse])
def list_my_bookings(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[BookingResponse]:
    stmt = (
        select(Booking)
        .options(selectinload(Booking.event))
        .where(Booking.user_id == current_user.id)
        .order_by(Booking.booked_at.desc(), Booking.id.desc())
    )
    return [BookingResponse.from_booking(item) for item in db.scalars(stmt).all()]


@bookings_router.post("/{booking_id}/cancel", response_model=BookingResponse)
def cancel_booking(
    booking_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> BookingResponse:
    booking = db.scalar(
        select(Booking).options(selectinload(Booking.event)).where(Booking.id == booking_id)
    )
    if booking is None:
        raise AppError(404, "booking_not_found", f"Booking {booking_id} not found")
    if booking.user_id != current_user.id:
        raise AppError(403, "forbidden", "Only the booking owner can cancel this booking")
    if booking.event.starts_at <= clock():
        raise AppError(409, "event_started", "Cannot cancel after the event has started")
    if booking.status == "cancelled":
        raise AppError(409, "already_cancelled", "Booking is already cancelled")

    # Conditional transition prevents concurrent double-cancel from refunding seats twice.
    cancelled_id = db.scalar(
        update(Booking)
        .where(Booking.id == booking_id, Booking.status == "confirmed")
        .values(status="cancelled")
        .returning(Booking.id)
    )
    if cancelled_id is None:
        raise AppError(409, "already_cancelled", "Booking is already cancelled")

    db.execute(
        update(Event)
        .where(Event.id == booking.event_id)
        .values(seats_available=Event.seats_available + booking.tickets)
    )
    db.commit()
    db.refresh(booking)
    return BookingResponse.from_booking(booking)
