from alembic import context

from app.db import Base, database_url, make_engine
from app.models import Game

assert Game.metadata is Base.metadata


def include_name(name, type_, _parent_names):
    return type_ != "schema" or name == "poker_night"


def run():
    url = database_url()
    options = {
        "target_metadata": Base.metadata,
        "include_schemas": True,
        "include_name": include_name,
        "version_table_schema": "poker_night",
    }
    if context.is_offline_mode():
        context.configure(url=url, literal_binds=True, **options)
        with context.begin_transaction():
            context.execute("CREATE SCHEMA IF NOT EXISTS poker_night")
            context.run_migrations()
        return
    with make_engine(url).connect() as connection, connection.begin():
        connection.exec_driver_sql("SELECT pg_advisory_xact_lock(689312710)")
        connection.exec_driver_sql("CREATE SCHEMA IF NOT EXISTS poker_night")
        context.configure(connection=connection, **options)
        context.run_migrations()


run()
