import os

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from app import db as database
from app import realtime
from app.main import app


@pytest.fixture(scope="session")
def postgres(monkeypatch_session):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL to a dedicated PostgreSQL test database")
    db_url = make_url(url)
    assert db_url.get_backend_name() == "postgresql"
    assert db_url.database and db_url.database.endswith("_test")
    monkeypatch_session.setenv("DATABASE_URL", url)
    command.upgrade(Config("alembic.ini"), "head")
    engine = database.make_engine(database.database_url())
    factory = sessionmaker(engine, expire_on_commit=False)
    monkeypatch_session.setattr(database, "Sessions", factory)
    monkeypatch_session.setattr(realtime, "Sessions", factory)
    yield factory
    engine.dispose()


@pytest.fixture(scope="session")
def monkeypatch_session():
    with pytest.MonkeyPatch.context() as patch:
        yield patch


@pytest.fixture
def client(postgres):
    with postgres.begin() as db:
        db.execute(
            text(
                "TRUNCATE poker_night.games, poker_night.rate_limits, poker_night.owner_sessions CASCADE"
            )
        )
    with TestClient(app) as browser:
        yield browser
