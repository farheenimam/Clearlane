"""Postgres-backed job queue (FOR UPDATE SKIP LOCKED) + status events.

Replaces Redis/arq on this machine (no Docker/Redis available); documented in PLAN.md. Jobs are idempotent via a
unique idempotency_key; failures retry with exponential backoff up to max_attempts.
"""
from __future__ import annotations

import asyncio
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from sqlalchemy import select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import system_session
from app.models import Event, Job

log = structlog.get_logger()
Handler = Callable[[dict[str, Any]], Awaitable[None]]


async def enqueue(session: AsyncSession, kind: str, payload: dict[str, Any], key: str,
                  delay_s: float = 0.0) -> None:
    stmt = insert(Job).values(
        id=uuid.uuid4(), kind=kind, payload=payload, idempotency_key=key, status="queued", max_attempts=5,
        run_after=datetime.now(UTC) + timedelta(seconds=delay_s),
    ).on_conflict_do_nothing(index_elements=["idempotency_key"])
    await session.execute(stmt)
    await session.execute(text("NOTIFY jobs"))


async def emit(session: AsyncSession, org_id: uuid.UUID, case_id: uuid.UUID, stage: str, state: str,
               message: str | None = None, document_id: uuid.UUID | None = None,
               run_id: uuid.UUID | None = None) -> None:
    payload = {"case_id": str(case_id), "stage": stage, "state": state, "message": message,
               "document_id": str(document_id) if document_id else None, "run_id": str(run_id) if run_id else None,
               "at": datetime.now(UTC).isoformat()}
    session.add(Event(org_id=org_id, case_id=case_id, payload=payload))
    await session.flush()


async def _claim() -> Job | None:
    async with system_session() as s, s.begin():
        job = (await s.execute(
            select(Job).where(Job.status == "queued", Job.run_after <= datetime.now(UTC))
            .order_by(Job.created_at).limit(1).with_for_update(skip_locked=True)
        )).scalar_one_or_none()
        if job is None:
            return None
        job.status = "running"
        job.attempts += 1
        job.locked_at = datetime.now(UTC)
        return job


async def _finish(job_id: uuid.UUID, ok: bool, err: str | None, attempts: int, max_attempts: int) -> None:
    async with system_session() as s, s.begin():
        if ok:
            await s.execute(update(Job).where(Job.id == job_id).values(status="done", last_error=None))
        elif attempts < max_attempts:
            await s.execute(update(Job).where(Job.id == job_id).values(
                status="queued", last_error=err, run_after=datetime.now(UTC) + timedelta(seconds=5 * 2 ** attempts)))
        else:
            await s.execute(update(Job).where(Job.id == job_id).values(status="failed", last_error=err))


async def recover_stale(max_age_s: int = 600) -> None:
    """Jobs left 'running' by a crashed worker go back to the queue."""
    async with system_session() as s, s.begin():
        await s.execute(update(Job).where(
            Job.status == "running", Job.locked_at < datetime.now(UTC) - timedelta(seconds=max_age_s)
        ).values(status="queued"))


async def worker_loop(handlers: dict[str, Handler], stop: asyncio.Event, concurrency: int = 4) -> None:
    await recover_stale()
    sem = asyncio.Semaphore(concurrency)
    tasks: set[asyncio.Task[None]] = set()

    async def run(job: Job) -> None:
        async with sem:
            try:
                await handlers[job.kind]({**job.payload, "_attempt": job.attempts, "_max": job.max_attempts})
                await _finish(job.id, True, None, job.attempts, job.max_attempts)
            except Exception as e:
                log.warning("job_failed", kind=job.kind, job_id=str(job.id), error=type(e).__name__)
                await _finish(job.id, False, f"{type(e).__name__}: {str(e)[:200]}", job.attempts, job.max_attempts)

    while not stop.is_set():
        if sem.locked():
            await asyncio.sleep(0.1)
            continue
        job = await _claim()
        if job is None:
            try:
                await asyncio.wait_for(stop.wait(), timeout=0.3)
            except TimeoutError:
                pass
            continue
        t = asyncio.create_task(run(job))
        tasks.add(t)
        t.add_done_callback(tasks.discard)
    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)
