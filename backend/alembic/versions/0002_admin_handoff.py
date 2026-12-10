"""Add optional administrator seats and pending handoffs."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None
SCHEMA = "poker_night"


def upgrade():
    op.add_column("games", sa.Column("admin_player_id", sa.String(24)), schema=SCHEMA)
    op.create_foreign_key(
        "fk_games_admin_player",
        "games",
        "players",
        ["id", "admin_player_id"],
        ["game_id", "id"],
        source_schema=SCHEMA,
        referent_schema=SCHEMA,
    )
    op.create_table(
        "admin_handoffs",
        sa.Column("game_id", sa.String(24), primary_key=True),
        sa.Column("recipient_id", sa.String(24), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("final_chip_value", sa.BigInteger(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["game_id"], ["poker_night.games.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["game_id", "recipient_id"],
            ["poker_night.players.game_id", "poker_night.players.id"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("final_chip_value >= 0"),
        schema=SCHEMA,
    )


def downgrade():
    op.drop_table("admin_handoffs", schema=SCHEMA)
    op.drop_constraint("fk_games_admin_player", "games", schema=SCHEMA, type_="foreignkey")
    op.drop_column("games", "admin_player_id", schema=SCHEMA)
