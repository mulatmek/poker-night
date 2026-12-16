from datetime import timedelta
from hashlib import sha256
from secrets import token_urlsafe
from threading import BoundedSemaphore

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException
from sqlalchemy import case, delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import now
from app.models import Game, GameSession, RateLimit

hasher = PasswordHasher(time_cost=3, memory_cost=32768, parallelism=2)
hash_slots = BoundedSemaphore(4)


def digest(value: str) -> str:
    return sha256(value.encode()).hexdigest()


def hash_secret(value: str) -> str:
    with hash_slots:
        return hasher.hash(value)


def verify_secret(stored: str, value: str) -> bool:
    try:
        with hash_slots:
            return hasher.verify(stored, value)
    except (InvalidHashError, VerificationError):
        return False


def new_session(db: Session, game: Game, role: str) -> dict[str, str]:
    token = token_urlsafe(32)
    db.add(
        GameSession(
            game_id=game.id,
            token_hash=digest(token),
            role=role,
            expires_at=now() + timedelta(days=180),
        )
    )
    return {"game_id": game.id, "token": token, "role": role}


def lookup_session(db: Session, game_id: str, token: str) -> GameSession | None:
    if len(token) != 43:
        return None
    return db.scalar(
        select(GameSession).where(
            GameSession.game_id == game_id,
            GameSession.token_hash == digest(token),
            GameSession.expires_at > now(),
        )
    )


def rate_limit(db: Session, scope: str, maximum: int) -> None:
    timestamp = now()
    key = digest(scope)
    # The upsert serializes competing attempts using the same key.
    statement = insert(RateLimit).values(
        key=key,
        attempts=1,
        resets_at=timestamp + timedelta(minutes=10),
    )
    expired = RateLimit.resets_at <= timestamp
    update = statement.on_conflict_do_update(
        index_elements=[RateLimit.key],
        set_={
            "attempts": case((expired, 1), else_=RateLimit.attempts + 1),
            "resets_at": case((expired, statement.excluded.resets_at), else_=RateLimit.resets_at),
        },
        where=expired | (RateLimit.attempts < maximum),
    ).returning(RateLimit.attempts)
    attempts = db.scalar(update)
    if attempts == 1:
        stale = (
            select(RateLimit.key)
            .where(RateLimit.resets_at <= timestamp)
            .limit(200)
            .with_for_update(skip_locked=True)
        )
        db.execute(delete(RateLimit).where(RateLimit.key.in_(stale)))
    db.commit()
    if attempts is None:
        raise HTTPException(
            429, "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.", headers={"Retry-After": "600"}
        )
