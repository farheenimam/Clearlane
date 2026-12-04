from __future__ import annotations

import os

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("GEMINI_API_KEY", "")  # unit/integration tests never call Gemini

import pytest

from app.config.settings import get_settings


@pytest.fixture(scope="session")
async def db_ready():
    get_settings.cache_clear()
    from app.ingest.load import load
    from app.migrate import migrate

    await migrate()
    await load()
    yield
