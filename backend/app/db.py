import os
from collections.abc import Iterator
from datetime import UTC, datetime

from sqlalchemy import MetaData, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.types import DateTime, TypeDecorator


def now() -> datetime:
    return datetime.now(UTC)


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "postgresql://poker:poker@localhost:5432/poker")
    return url.replace("postgresql://", "postgresql+psycopg://", 1)


class UTCDateTime(TypeDecorator[datetime]):
    impl = DateTime(timezone=True)
    cache_ok = True

    def process_result_value(self, value, dialect):
        return value.astimezone(UTC) if value is not None else None


class Base(DeclarativeBase):
    metadata = MetaData(schema="poker_night")


def make_engine(url: str):
    return create_engine(url, pool_pre_ping=True, pool_size=4, max_overflow=2)


engine = make_engine(database_url())
Sessions = sessionmaker(engine, expire_on_commit=False)


def db_session() -> Iterator[Session]:
    with Sessions() as db:
        yield db
