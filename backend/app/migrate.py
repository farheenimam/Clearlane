"""Idempotent schema migration (run: `uv run python -m app.migrate`).

Deviation from PLAN (Alembic): a single idempotent script is used for the hackathon; it is safe to re-run.
Creates: pgvector extension, tables, the non-owner role `app_rls`, RLS policies on every tenant table,
append-only grants for audit_log, an HNSW index for embeddings and a GIN index for full-text search.
"""
from __future__ import annotations

import asyncio

from sqlalchemy import text

from app.db import engine, ensure_database
from app.models import TENANT_TABLES, Base

GLOBAL_READ = ("orgs", "users", "memberships", "sources", "source_chunks", "rules")


async def migrate() -> None:
    await ensure_database()
    eng = engine()
    async with eng.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)
        await conn.execute(text("""
            DO $$ BEGIN
              IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
                CREATE ROLE app_rls NOLOGIN;
              END IF;
            END $$;"""))
        # A non-superuser owner (e.g. Neon's neondb_owner) must be a member of app_rls to `SET LOCAL ROLE app_rls`.
        await conn.execute(text("""
            DO $$ BEGIN
              BEGIN
                EXECUTE format('GRANT app_rls TO %I', current_user);
              EXCEPTION WHEN OTHERS THEN NULL;
              END;
            END $$;"""))
        await conn.execute(text("GRANT USAGE ON SCHEMA public TO app_rls"))
        await conn.execute(text("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_rls"))
        for t in GLOBAL_READ:
            await conn.execute(text(f"GRANT SELECT ON {t} TO app_rls"))
        for t in TENANT_TABLES:
            if t == "audit_log":
                await conn.execute(text("GRANT SELECT, INSERT ON audit_log TO app_rls"))
                await conn.execute(text("REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM app_rls"))
            else:
                await conn.execute(text(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {t} TO app_rls"))
            await conn.execute(text(f"ALTER TABLE {t} ENABLE ROW LEVEL SECURITY"))
            await conn.execute(text(f"DROP POLICY IF EXISTS tenant_isolation ON {t}"))
            await conn.execute(text(
                f"CREATE POLICY tenant_isolation ON {t} TO app_rls "
                f"USING (org_id = NULLIF(current_setting('app.org_id', true), '')::uuid) "
                f"WITH CHECK (org_id = NULLIF(current_setting('app.org_id', true), '')::uuid)"
            ))
        await conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_chunks_embedding ON source_chunks "
            "USING hnsw (embedding vector_cosine_ops)"
        ))
        await conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_jobs_pick ON jobs (status, run_after)"
        ))


def main() -> None:
    asyncio.run(migrate())
    print("migration ok")


if __name__ == "__main__":
    main()