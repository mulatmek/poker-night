"""Add game-scoped contacts, WhatsApp preferences and message status."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None
SCHEMA = "poker_night"


def upgrade():
    op.add_column("games", sa.Column("whatsapp_group_invite_url", sa.Text()), schema=SCHEMA)
    op.add_column(
        "games",
        sa.Column("viewer_code_version", sa.BigInteger(), nullable=False, server_default="1"),
        schema=SCHEMA,
    )
    op.add_column("players", sa.Column("phone_number", sa.String(16)), schema=SCHEMA)
    op.add_column("players", sa.Column("contact_identity_id", sa.String(24)), schema=SCHEMA)
    op.add_column("players", sa.Column("updated_at", sa.DateTime(timezone=True)), schema=SCHEMA)
    op.execute("UPDATE poker_night.players SET updated_at = joined_at")
    op.alter_column(
        "players", "updated_at", nullable=False, server_default=sa.func.now(), schema=SCHEMA
    )
    op.add_column("request_records", sa.Column("result_entity_id", sa.String(24)), schema=SCHEMA)
    op.create_table(
        "communication_events",
        sa.Column("game_id", sa.String(24), primary_key=True),
        sa.Column("player_id", sa.String(24), primary_key=True),
        sa.Column("message_type", sa.String(12), primary_key=True),
        sa.Column("status", sa.String(6), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["game_id", "player_id"],
            ["poker_night.players.game_id", "poker_night.players.id"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("status IN ('OPENED', 'SENT')"),
        sa.CheckConstraint(
            "message_type IN ('invitation', 'purchases', 'account', 'exit', 'final', 'custom')",
        ),
        schema=SCHEMA,
    )


def downgrade():
    op.drop_table("communication_events", schema=SCHEMA)
    op.drop_column("request_records", "result_entity_id", schema=SCHEMA)
    op.drop_column("players", "updated_at", schema=SCHEMA)
    op.drop_column("players", "contact_identity_id", schema=SCHEMA)
    op.drop_column("players", "phone_number", schema=SCHEMA)
    op.drop_column("games", "viewer_code_version", schema=SCHEMA)
    op.drop_column("games", "whatsapp_group_invite_url", schema=SCHEMA)
