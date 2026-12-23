import os
from pathlib import Path

import psycopg
import pytest
from psycopg.rows import dict_row

FIXTURES = Path(__file__).parent / "fixtures"
SCHEMA = Path(__file__).parents[2] / "db" / "schema.sql"


def fixture_text(name: str) -> str:
    return (FIXTURES / name).read_text()


@pytest.fixture(scope="session")
def schema_sql():
    return SCHEMA.read_text()


@pytest.fixture
def db(schema_sql):
    """An empty database with the real schema. Wipes it, so the name must say it is for tests."""
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL is not set")
    with psycopg.connect(url, autocommit=True, row_factory=dict_row) as conn:
        assert conn.info.dbname.endswith("_test"), "refusing to wipe a database not named *_test"
        conn.execute("drop schema public cascade; create schema public")
        conn.execute(schema_sql)
        yield conn


@pytest.fixture
def rows(db):
    def run(sql):
        cursor = db.execute(sql)
        return cursor.fetchall() if cursor.description else []
    return run


@pytest.fixture
def store(db):
    from reentry.store import Store
    with Store(os.environ["TEST_DATABASE_URL"]) as s:
        yield s
