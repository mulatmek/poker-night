import os
from datetime import datetime, timedelta
from secrets import compare_digest, token_urlsafe
from typing import Annotated, Literal

from fastapi import APIRouter, Cookie, HTTPException, Request, Response
from pydantic import BaseModel, StringConstraints
from sqlalchemy import delete, select

from app.db import now
from app.models import Game, OwnerSession

from .routes import DB, client_ip
from .schemas import Input
from .security import digest, rate_limit, verify_secret

PATH = "/api/v1/owner"
COOKIE = "poker_owner"
SESSION_SECONDS = 3600
INVALID = "פרטי ההתחברות שגויים או שהחיבור פג."

router = APIRouter(prefix=PATH)
SessionCookie = Annotated[str | None, Cookie(alias=COOKIE)]


class OwnerCredentials(Input):
    username: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class GameSummary(BaseModel):
    id: str
    name: str
    status: Literal["ACTIVE", "EXPIRED", "COMPLETED"]
    created_at: datetime
    expires_at: datetime
    completed_at: datetime | None


def credentials() -> tuple[str, str]:
    username = os.environ.get("OWNER_USERNAME", "")
    password_hash = os.environ.get("OWNER_PASSWORD_HASH", "")
    if not username or not password_hash.startswith("$argon2id$"):
        raise HTTPException(401, INVALID)
    return username, password_hash


def session_hash(username: str, password_hash: str, token: str) -> str:
    return digest(f"{digest(username)}:{password_hash}:{token}")


@router.post("/session", status_code=204)
def sign_in(data: OwnerCredentials, request: Request, response: Response, db: DB):
    username, password_hash = credentials()
    rate_limit(db, f"owner-auth:{client_ip(request)}", 8)
    matches_password = verify_secret(password_hash, data.password)
    if not (compare_digest(digest(data.username), digest(username)) and matches_password):
        raise HTTPException(401, INVALID)
    token = token_urlsafe(32)
    timestamp = now()
    db.execute(delete(OwnerSession).where(OwnerSession.expires_at <= timestamp))
    if previous := request.cookies.get(COOKIE):
        db.execute(
            delete(OwnerSession).where(
                OwnerSession.token_hash == session_hash(username, password_hash, previous)
            )
        )
    db.add(
        OwnerSession(
            token_hash=session_hash(username, password_hash, token),
            expires_at=timestamp + timedelta(seconds=SESSION_SECONDS),
        )
    )
    db.commit()
    local_http = request.url.scheme == "http" and request.url.hostname in {
        "localhost",
        "127.0.0.1",
        "::1",
    }
    response.set_cookie(
        COOKIE,
        token,
        max_age=SESSION_SECONDS,
        path=PATH,
        httponly=True,
        secure=not local_http,
        samesite="strict",
    )


@router.delete("/session", status_code=204)
def sign_out(response: Response, db: DB, token: SessionCookie = None):
    if token and len(token) == 43:
        username, password_hash = credentials()
        db.execute(
            delete(OwnerSession).where(
                OwnerSession.token_hash == session_hash(username, password_hash, token)
            )
        )
        db.commit()
    response.delete_cookie(COOKIE, path=PATH, httponly=True, samesite="strict")


@router.get("/games")
def games(db: DB, token: SessionCookie = None) -> list[GameSummary]:
    username, password_hash = credentials()
    timestamp = now()
    if (
        not token
        or len(token) != 43
        or not db.scalar(
            select(OwnerSession.token_hash).where(
                OwnerSession.token_hash == session_hash(username, password_hash, token),
                OwnerSession.expires_at > timestamp,
            )
        )
    ):
        raise HTTPException(401, INVALID)
    rows = db.execute(
        select(Game.id, Game.name, Game.created_at, Game.expires_at, Game.completed_at).order_by(
            Game.created_at.desc(), Game.id
        )
    )
    return [
        GameSummary(
            id=row.id,
            name=row.name,
            status="COMPLETED"
            if row.completed_at
            else "EXPIRED"
            if row.expires_at <= timestamp
            else "ACTIVE",
            created_at=row.created_at,
            expires_at=row.expires_at,
            completed_at=row.completed_at,
        )
        for row in rows
    ]
