"""initial poker night schema"""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "games",
        sa.Column("id", sa.String(length=24), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("buy_in", sa.BigInteger(), nullable=False),
        sa.Column("code_hash", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.BigInteger(), nullable=False),
        sa.Column("draft", sa.JSON(), nullable=False),
        sa.CheckConstraint("buy_in > 0"),
        sa.PrimaryKeyConstraint("id"),
        schema="poker_night",
    )
    op.create_table(
        "rate_limits",
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("resets_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("key"),
        schema="poker_night",
    )
    op.create_index(
        op.f("ix_poker_night_rate_limits_resets_at"),
        "rate_limits",
        ["resets_at"],
        unique=False,
        schema="poker_night",
    )
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.String(length=24), nullable=False),
        sa.Column("game_id", sa.String(length=24), nullable=False),
        sa.Column("action", sa.String(length=48), nullable=False),
        sa.Column("entity_type", sa.String(length=16), nullable=False),
        sa.Column("entity_id", sa.String(length=24), nullable=False),
        sa.Column("previous_value", sa.JSON(), nullable=True),
        sa.Column("new_value", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["game_id"], ["poker_night.games.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        schema="poker_night",
    )
    op.create_index(
        op.f("ix_poker_night_audit_logs_game_id"),
        "audit_logs",
        ["game_id"],
        unique=False,
        schema="poker_night",
    )
    op.create_table(
        "players",
        sa.Column("id", sa.String(length=24), nullable=False),
        sa.Column("game_id", sa.String(length=24), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("display_name", sa.String(length=120), nullable=False),
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("exited_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("final_chip_value", sa.BigInteger(), nullable=True),
        sa.CheckConstraint("exited_at IS NULL OR final_chip_value IS NOT NULL"),
        sa.CheckConstraint("final_chip_value >= 0"),
        sa.ForeignKeyConstraint(["game_id"], ["poker_night.games.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("game_id", "display_name"),
        sa.UniqueConstraint("game_id", "id"),
        schema="poker_night",
    )
    op.create_table(
        "request_records",
        sa.Column("game_id", sa.String(length=24), nullable=False),
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("fingerprint", sa.String(length=64), nullable=False),
        sa.ForeignKeyConstraint(["game_id"], ["poker_night.games.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("game_id", "key"),
        schema="poker_night",
    )
    op.create_table(
        "sessions",
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("game_id", sa.String(length=24), nullable=False),
        sa.Column("role", sa.String(length=6), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("role IN ('admin', 'viewer')"),
        sa.ForeignKeyConstraint(["game_id"], ["poker_night.games.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("token_hash"),
        schema="poker_night",
    )
    op.create_index(
        op.f("ix_poker_night_sessions_expires_at"),
        "sessions",
        ["expires_at"],
        unique=False,
        schema="poker_night",
    )
    op.create_index(
        op.f("ix_poker_night_sessions_game_id"),
        "sessions",
        ["game_id"],
        unique=False,
        schema="poker_night",
    )
    op.create_table(
        "purchases",
        sa.Column("id", sa.String(length=24), nullable=False),
        sa.Column("game_id", sa.String(length=24), nullable=False),
        sa.Column("player_id", sa.String(length=24), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("method", sa.String(length=12), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("method IN ('CASH', 'SETTLE_LATER')"),
        sa.CheckConstraint("amount > 0"),
        sa.ForeignKeyConstraint(
            ["game_id", "player_id"],
            ["poker_night.players.game_id", "poker_night.players.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="poker_night",
    )
    op.create_index(
        op.f("ix_poker_night_purchases_game_id"),
        "purchases",
        ["game_id"],
        unique=False,
        schema="poker_night",
    )
    op.create_index(
        op.f("ix_poker_night_purchases_player_id"),
        "purchases",
        ["player_id"],
        unique=False,
        schema="poker_night",
    )


def downgrade():
    op.drop_index(
        op.f("ix_poker_night_purchases_player_id"), table_name="purchases", schema="poker_night"
    )
    op.drop_index(
        op.f("ix_poker_night_purchases_game_id"), table_name="purchases", schema="poker_night"
    )
    op.drop_table("purchases", schema="poker_night")
    op.drop_index(
        op.f("ix_poker_night_sessions_game_id"), table_name="sessions", schema="poker_night"
    )
    op.drop_index(
        op.f("ix_poker_night_sessions_expires_at"), table_name="sessions", schema="poker_night"
    )
    op.drop_table("sessions", schema="poker_night")
    op.drop_table("request_records", schema="poker_night")
    op.drop_table("players", schema="poker_night")
    op.drop_index(
        op.f("ix_poker_night_audit_logs_game_id"), table_name="audit_logs", schema="poker_night"
    )
    op.drop_table("audit_logs", schema="poker_night")
    op.drop_index(
        op.f("ix_poker_night_rate_limits_resets_at"), table_name="rate_limits", schema="poker_night"
    )
    op.drop_table("rate_limits", schema="poker_night")
    op.drop_table("games", schema="poker_night")
