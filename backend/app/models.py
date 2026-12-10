from datetime import datetime
from secrets import token_urlsafe
from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base, UTCDateTime, now


def new_id() -> str:
    return token_urlsafe(18)


class Game(Base):
    __tablename__ = "games"
    __table_args__ = (
        CheckConstraint("buy_in > 0"),
        ForeignKeyConstraint(
            ["id", "admin_player_id"],
            ["players.game_id", "players.id"],
            name="fk_games_admin_player",
            use_alter=True,
        ),
    )

    id: Mapped[str] = mapped_column(String(24), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(100))
    buy_in: Mapped[int] = mapped_column(BigInteger)
    code_hash: Mapped[str] = mapped_column(String(255))
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    version: Mapped[int] = mapped_column(BigInteger, default=1)
    draft: Mapped[dict[str, int]] = mapped_column(JSON, default=dict)
    admin_player_id: Mapped[str | None] = mapped_column(String(24))

    @property
    def status(self) -> str:
        if self.completed_at:
            return "COMPLETED"
        return "EXPIRED" if self.expires_at <= now() else "ACTIVE"


class Player(Base):
    __tablename__ = "players"
    __table_args__ = (
        UniqueConstraint("game_id", "id"),
        UniqueConstraint("game_id", "display_name"),
        CheckConstraint("final_chip_value >= 0"),
        CheckConstraint("exited_at IS NULL OR final_chip_value IS NOT NULL"),
    )

    id: Mapped[str] = mapped_column(String(24), primary_key=True, default=new_id)
    game_id: Mapped[str] = mapped_column(ForeignKey(Game.id, ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(100))
    display_name: Mapped[str] = mapped_column(String(120))
    joined_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now)
    exited_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    final_chip_value: Mapped[int | None] = mapped_column(BigInteger)


class Purchase(Base):
    __tablename__ = "purchases"
    __table_args__ = (
        ForeignKeyConstraint(
            ["game_id", "player_id"],
            [Player.game_id, Player.id],
            ondelete="CASCADE",
        ),
        CheckConstraint("amount > 0"),
        CheckConstraint("method IN ('CASH', 'SETTLE_LATER')"),
    )

    id: Mapped[str] = mapped_column(String(24), primary_key=True, default=new_id)
    game_id: Mapped[str] = mapped_column(String(24), index=True)
    player_id: Mapped[str] = mapped_column(String(24), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
    method: Mapped[str] = mapped_column(String(12))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now, onupdate=now)


class GameSession(Base):
    __tablename__ = "sessions"
    __table_args__ = (CheckConstraint("role IN ('admin', 'viewer')"),)

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    game_id: Mapped[str] = mapped_column(ForeignKey(Game.id, ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(6))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)


class AdminHandoff(Base):
    __tablename__ = "admin_handoffs"
    __table_args__ = (
        ForeignKeyConstraint(
            ["game_id", "recipient_id"], ["players.game_id", "players.id"], ondelete="CASCADE"
        ),
        CheckConstraint("final_chip_value >= 0"),
    )

    game_id: Mapped[str] = mapped_column(ForeignKey(Game.id, ondelete="CASCADE"), primary_key=True)
    recipient_id: Mapped[str] = mapped_column(String(24))
    code_hash: Mapped[str] = mapped_column(String(64))
    final_chip_value: Mapped[int] = mapped_column(BigInteger)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)


class RequestRecord(Base):
    __tablename__ = "request_records"

    game_id: Mapped[str] = mapped_column(ForeignKey(Game.id, ondelete="CASCADE"), primary_key=True)
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64))


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(24), primary_key=True, default=new_id)
    game_id: Mapped[str] = mapped_column(ForeignKey(Game.id, ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(48))
    entity_type: Mapped[str] = mapped_column(String(16))
    entity_id: Mapped[str] = mapped_column(String(24))
    previous_value: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    new_value: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now)


class RateLimit(Base):
    __tablename__ = "rate_limits"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    attempts: Mapped[int]
    resets_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
