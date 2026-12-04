"""Database engine/session. In development, if DATABASE_URL is unset, an embedded Postgres 16 + pgvector
(pgserver, data in data/pg) is started automatically — no Docker needed on this machine."""
from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from functools import lru_cache
from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.config.settings import ROOT, get_settings


def _embedded_port() -> int:
    """Port of the embedded dev Postgres (data/pg). Starts it via pgserver if it is not running."""
    pid_file = ROOT / "data" / "pg" / "postmaster.pid"
    if pid_file.exists():
        lines = pid_file.read_text().splitlines()
        if len(lines) >= 4 and lines[3].strip().isdigit():
            import socket

            with socket.socket() as sk:  # pid file can be stale after a reboot: only trust a live port
                sk.settimeout(0.5)
                if sk.connect_ex(("127.0.0.1", int(lines[3].strip()))) == 0:
                    return int(lines[3].strip())
    import pgserver  # dev-only

    srv = pgserver.get_server(str(ROOT / "data" / "pg"), cleanup_mode=None)
    return int(srv.get_uri().rsplit(":", 1)[1].split("/")[0])


def _db_name() -> str:
    return "importcheck_test" if get_settings().app_env == "test" else "importcheck"


async def ensure_database() -> None:
    """Create the dev/test database on the embedded server if missing (no-op when DATABASE_URL is set)."""
    if get_settings().database_url:
        return
    import asyncpg

    conn = await asyncpg.connect(f"postgresql://postgres@127.0.0.1:{_embedded_port()}/postgres")
    try:
        if not await conn.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", _db_name()):
            await conn.execute(f'CREATE DATABASE "{_db_name()}"')
    finally:
        await conn.close()


def _normalize_url(url: str) -> str:
    """Neon/Heroku-style URLs carry libpq options that asyncpg rejects (`sslmode=`, `channel_binding=`).
    Translate them so a connection string pasted straight from the Neon console works."""
    u = make_url(url)
    q = dict(u.query)
    if "sslmode" in q:
        q.setdefault("ssl", q.pop("sslmode"))
        q.pop("sslmode", None)
    q.pop("channel_binding", None)
    return u.set(query=q).render_as_string(hide_password=False)


@lru_cache
def database_url() -> str:
    s = get_settings()
    if s.database_url:
        return _normalize_url(s.database_url)
    if s.is_prod_like:
        raise RuntimeError("DATABASE_URL must be set outside development")
    return f"postgresql+asyncpg://postgres@127.0.0.1:{_embedded_port()}/{_db_name()}"


@lru_cache
def engine() -> AsyncEngine:
    # Neon's `-pooler` host (and any PgBouncer in transaction mode) shares server connections between clients, so
    # asyncpg's cached prepared statements collide ("prepared statement ... already exists"). Disable the cache and
    # give every statement a unique name; this is harmless on a direct connection.
    return create_async_engine(
        database_url(), pool_size=10, max_overflow=20, pool_recycle=120,  # no pre_ping: it costs a network round trip per request
        connect_args={"statement_cache_size": 0, "prepared_statement_cache_size": 0,
                      "prepared_statement_name_func": lambda: f"__asyncpg_{uuid4()}__"},
    )


@lru_cache
def sessionmaker() -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine(), expire_on_commit=False)


@asynccontextmanager
async def system_session() -> AsyncIterator[AsyncSession]:
    """Session without tenant RLS (pipeline workers, auth, migrations). Callers must scope by org_id."""
    async with sessionmaker()() as s:
        yield s


@asynccontextmanager
async def tenant_session(org_id: str) -> AsyncIterator[AsyncSession]:
    """Request session: switches to the non-owner role `app_rls` and sets app.org_id so Postgres
    row-level security enforces tenant isolation in addition to the repository filters."""
    async with sessionmaker()() as s:
        async with s.begin():
            # one round trip instead of two (set_config('role', ..., true) == SET LOCAL ROLE)
            await s.execute(text("SELECT set_config('role', 'app_rls', true), set_config('app.org_id', :o, true)"),
                            {"o": str(org_id)})
            yield s