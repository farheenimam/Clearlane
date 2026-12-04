"""Append-only, hash-chained audit log (verdicts, overrides, outbound messages, uploads, auth events)."""
from __future__ import annotations

import hashlib
import json
import uuid
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditLog


def _digest(prev: str | None, body: dict[str, Any]) -> str:
    raw = json.dumps(body, sort_keys=True, default=str, separators=(",", ":"))
    return hashlib.sha256(f"{prev or ''}|{raw}".encode()).hexdigest()


async def append(session: AsyncSession, *, org_id: uuid.UUID | str, action: str, target_type: str,
                 target_id: str, payload: dict[str, Any], actor_id: uuid.UUID | str | None = None,
                 actor_email: str | None = None, case_id: uuid.UUID | str | None = None) -> AuditLog:
    org = uuid.UUID(str(org_id))
    # serialise appends per org so the chain is linear
    await session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:o))"), {"o": str(org)})
    prev = (await session.execute(
        select(AuditLog.hash).where(AuditLog.org_id == org).order_by(AuditLog.id.desc()).limit(1)
    )).scalar_one_or_none()
    body = {"org_id": str(org), "action": action, "target_type": target_type, "target_id": str(target_id),
            "payload": payload, "actor_id": str(actor_id) if actor_id else None, "case_id": str(case_id) if case_id
            else None}
    row = AuditLog(org_id=org, case_id=uuid.UUID(str(case_id)) if case_id else None,
                   actor_id=uuid.UUID(str(actor_id)) if actor_id else None, actor_email=actor_email, action=action,
                   target_type=target_type, target_id=str(target_id), payload=payload, prev_hash=prev,
                   hash=_digest(prev, body))
    session.add(row)
    await session.flush()
    return row


async def verify_chain(session: AsyncSession, org_id: uuid.UUID | str) -> bool:
    rows = (await session.execute(
        select(AuditLog).where(AuditLog.org_id == uuid.UUID(str(org_id))).order_by(AuditLog.id)
    )).scalars().all()
    prev = None
    for r in rows:
        body = {"org_id": str(r.org_id), "action": r.action, "target_type": r.target_type, "target_id": r.target_id,
                "payload": r.payload, "actor_id": str(r.actor_id) if r.actor_id else None,
                "case_id": str(r.case_id) if r.case_id else None}
        if r.prev_hash != prev or r.hash != _digest(prev, body):
            return False
        prev = r.hash
    return True
