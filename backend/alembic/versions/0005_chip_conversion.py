"""Store optional game chip ratios and recorded chip counts."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None
SCHEMA = "poker_night"
COLUMNS = (
    ("games", "chips_per_buy_in", "ck_games_chips_per_buy_in_positive", ">"),
    ("players", "final_chip_count", "ck_players_final_chip_count_nonnegative", ">="),
    ("admin_handoffs", "final_chip_count", "ck_admin_handoffs_final_chip_count_nonnegative", ">="),
)


def upgrade():
    for table, column, constraint, operator in COLUMNS:
        op.add_column(table, sa.Column(column, sa.BigInteger()), schema=SCHEMA)
        op.create_check_constraint(constraint, table, f"{column} {operator} 0", schema=SCHEMA)


def downgrade():
    # Configured games store their active drafts as counts. Clear those drafts before
    # falling back to money inputs. Recorded exit and final values are already in agorot.
    op.execute("UPDATE poker_night.games SET draft = '{}' WHERE chips_per_buy_in IS NOT NULL")
    for table, column, constraint, _ in reversed(COLUMNS):
        op.drop_constraint(constraint, table, schema=SCHEMA)
        op.drop_column(table, column, schema=SCHEMA)
