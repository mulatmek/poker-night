"""Store the collection link, custodian and manually verified receipts."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None
SCHEMA = "poker_night"


def upgrade():
    op.drop_constraint("purchases_method_check", "purchases", schema=SCHEMA)
    op.create_check_constraint(
        "purchases_method_check",
        "purchases",
        "method IN ('CASH', 'BIT', 'SETTLE_LATER')",
        schema=SCHEMA,
    )
    op.add_column("games", sa.Column("bit_group_url", sa.Text()), schema=SCHEMA)
    op.add_column("games", sa.Column("bit_custodian", sa.String(100)), schema=SCHEMA)
    op.add_column(
        "players",
        sa.Column("bit_received", sa.BigInteger(), nullable=False, server_default="0"),
        schema=SCHEMA,
    )
    op.create_check_constraint(
        "ck_players_bit_received_nonnegative", "players", "bit_received >= 0", schema=SCHEMA
    )


def downgrade():
    op.drop_constraint("purchases_method_check", "purchases", schema=SCHEMA)
    op.create_check_constraint(
        "purchases_method_check", "purchases", "method IN ('CASH', 'SETTLE_LATER')", schema=SCHEMA
    )
    op.drop_constraint("ck_players_bit_received_nonnegative", "players", schema=SCHEMA)
    op.drop_column("players", "bit_received", schema=SCHEMA)
    op.drop_column("games", "bit_custodian", schema=SCHEMA)
    op.drop_column("games", "bit_group_url", schema=SCHEMA)
