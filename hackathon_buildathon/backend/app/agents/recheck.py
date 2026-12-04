"""Re-check orchestrator logic (PDF section 6): match new findings to previously open issues.

Finding identity = hash(rule_code, field, doc types). Given the previous findings (with statuses) and the new
run's findings, decide per key: closed / still open / reopened / new. Overridden findings stay overridden unless
their values changed (then they reopen so a human looks again).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from app.agents.schemas import FindingDraft


@dataclass
class Merge:
    upserts: list[tuple[str, FindingDraft, str]] = field(default_factory=list)  # (key, draft, new_status)
    close_keys: list[str] = field(default_factory=list)
    diff: dict[str, int] = field(default_factory=lambda: {"closed": 0, "still_open": 0, "reopened": 0, "new": 0})


def _vals(values: list[Any]) -> list[tuple[Any, Any]]:
    out = []
    for v in values:
        d = v if isinstance(v, dict) else v.model_dump()
        out.append((d.get("doc_type"), d.get("value")))
    return sorted(out, key=str)


def merge(previous: dict[str, dict[str, Any]], new: list[FindingDraft]) -> Merge:
    """previous: key -> {"status": ..., "values": [...]}"""
    m = Merge()
    new_keys = set()
    for d in new:
        k = d.key()
        if k in new_keys:
            continue
        new_keys.add(k)
        prev = previous.get(k)
        if prev is None:
            m.upserts.append((k, d, "open"))
            m.diff["new"] += 1
        elif prev["status"] == "closed":
            m.upserts.append((k, d, "reopened"))
            m.diff["reopened"] += 1
        elif prev["status"] == "overridden":
            changed = _vals(prev["values"]) != _vals([v.model_dump() for v in d.values])
            m.upserts.append((k, d, "reopened" if changed else "overridden"))
            m.diff["reopened" if changed else "still_open"] += 1
        else:
            m.upserts.append((k, d, prev["status"]))
            m.diff["still_open"] += 1
    for k, prev in previous.items():
        if k not in new_keys and prev["status"] in ("open", "reopened", "overridden"):
            m.close_keys.append(k)
            m.diff["closed"] += 1
    return m
