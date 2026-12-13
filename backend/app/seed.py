from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.auth import User, hash_password
from app.database import Base, SessionLocal, engine
from app.events import Event


def seed() -> None:
    Base.metadata.create_all(bind=engine)
    now = datetime.now(UTC)

    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == "admin@boxoffice.local")) is None:
            db.add(
                User(
                    email="admin@boxoffice.local",
                    name="Box Office Admin",
                    password_hash=hash_password("admin1234"),
                    role="admin",
                    created_at=now,
                )
            )
        if db.scalar(select(User).where(User.email == "patron@boxoffice.local")) is None:
            db.add(
                User(
                    email="patron@boxoffice.local",
                    name="Maya Lin",
                    password_hash=hash_password("patron1234"),
                    role="customer",
                    created_at=now,
                )
            )

        sample_events = [
            Event(
                event_code="JAZZ-201",
                name="Midnight Brass Quartet",
                venue="Blue Note Hall",
                category="concert",
                starts_at=now + timedelta(days=3, hours=4),
                ticket_price=Decimal("45.00"),
                seats_available=84,
            ),
            Event(
                event_code="TH-044",
                name="The Glass Menagerie",
                venue="Lyric Playhouse",
                category="theatre",
                starts_at=now + timedelta(days=5, hours=6),
                ticket_price=Decimal("62.50"),
                seats_available=18,
            ),
            Event(
                event_code="CONF-09",
                name="Distributed Systems Forum",
                venue="Civic Assembly Room B",
                category="conference",
                starts_at=now + timedelta(days=8, hours=1),
                ticket_price=Decimal("180.00"),
                seats_available=120,
            ),
            Event(
                event_code="SPT-712",
                name="City Rovers vs United",
                venue="Harbor Stadium",
                category="sports",
                starts_at=now + timedelta(days=11, hours=5),
                ticket_price=Decimal("35.00"),
                seats_available=4,
            ),
            Event(
                event_code="CON-889",
                name="String Quartet in D",
                venue="Conservatory Chapel",
                category="concert",
                starts_at=now + timedelta(days=14, hours=7),
                ticket_price=Decimal("54.00"),
                seats_available=0,
            ),
        ]

        for event in sample_events:
            if db.scalar(select(Event).where(Event.event_code == event.event_code)) is None:
                db.add(event)

        db.commit()


if __name__ == "__main__":
    seed()
