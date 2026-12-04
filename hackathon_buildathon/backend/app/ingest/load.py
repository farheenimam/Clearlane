"""Load fetched sources + rules into Postgres (run after app.ingest.fetch).

- registers each successfully fetched source with url, title, number, effective date (only if printed),
  superseded_by, fetch date, sha256
- chunks text (page-aware), computes tsvector; embeds with gemini-embedding-2 @1536 if a key is set
- validates every rule citation: the quote must be a whitespace-normalised substring of the source text,
  otherwise the rule is stored as `unverified` (never presented as fact)
Usage: uv run python -m app.ingest.load
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import re
from datetime import date, datetime
from typing import Any

import yaml
from sqlalchemy import delete, select, text

from app.db import system_session
from app.ingest.fetch import LOG_PATH, RAW_DIR, RULES_DIR, load_sources
from app.ingest.text import raw_to_pages
from app.llm.factory import get_provider
from app.llm.provider import LLMError
from app.models import Rule, Source, SourceChunk

CHUNK_CHARS = 1200
OVERLAP = 150


def norm_ws(s: str) -> str:
    return re.sub(r"\s+", " ", s.replace("�", "-")).strip().lower()


def chunk_page(page_text: str) -> list[str]:
    lines = page_text.splitlines()
    chunks, cur = [], ""
    for ln in lines:
        if len(cur) + len(ln) + 1 > CHUNK_CHARS and cur:
            chunks.append(cur)
            cur = cur[-OVERLAP:] + "\n" + ln
        else:
            cur = f"{cur}\n{ln}" if cur else ln
    if cur.strip():
        chunks.append(cur)
    return chunks


def source_text(sid: str, log: dict[str, Any]) -> list[str]:
    e = log[sid]
    raw = (RAW_DIR / f"{e['sha256']}.{e['ext']}").read_bytes()
    return raw_to_pages(raw, e["ext"])


def quote_in_source(quote: str, pages: list[str]) -> int | None:
    """Return 1-based page where the quote occurs (whitespace-normalised), else None."""
    q = norm_ws(quote)
    for i, p in enumerate(pages, 1):
        if q in norm_ws(p):
            return i
    joined = norm_ws(" ".join(pages))
    return 0 if q in joined else None


async def load() -> dict[str, Any]:
    log = json.loads(LOG_PATH.read_text(encoding="utf-8"))
    with open(RULES_DIR / "rules.yaml", encoding="utf-8") as f:  # noqa: ASYNC230 - CLI loader
        rules_doc = yaml.safe_load(f)
    overrides = rules_doc.get("source_overrides", {})
    provider = get_provider()
    report: dict[str, Any] = {"sources": {}, "rules": {}}
    pages_by_source: dict[str, list[str]] = {}

    async with system_session() as s:
        for src in load_sources():
            sid = src["id"]
            entry = log.get(sid)
            if not entry or not entry.get("ok"):
                report["sources"][sid] = "not fetched"
                continue
            pages = source_text(sid, log)
            pages_by_source[sid] = pages
            ov = overrides.get(sid, {})
            eff = ov.get("effective_date", src.get("effective_date"))
            row = Source(
                id=sid, url=src["url"], title=src["title"], number=ov.get("number", src.get("number")),
                issuer=src.get("issuer"), effective_date=date.fromisoformat(eff) if eff else None,
                superseded_by=ov.get("superseded_by"), fetched_at=datetime.fromisoformat(entry["fetched_at"]),
                sha256=entry["sha256"], raw_path=f"data/rules/raw/{entry['sha256']}.{entry['ext']}",
                status="verified",
            )
            await s.merge(row)
            await s.execute(delete(SourceChunk).where(SourceChunk.source_id == sid))
            ordinal = 0
            for pno, ptxt in enumerate(pages, 1):
                for ch in chunk_page(ptxt):
                    ordinal += 1
                    s.add(SourceChunk(source_id=sid, ordinal=ordinal, page=pno, text=ch,
                                      sha256=hashlib.sha256(ch.encode()).hexdigest()))
            report["sources"][sid] = f"{ordinal} chunks"
        await s.flush()
        await s.execute(text("UPDATE source_chunks SET tsv = to_tsvector('simple', text) WHERE tsv IS NULL"))

        for r in rules_doc["rules"]:
            cits, problems = [], []
            for c in r["citations"]:
                pages = pages_by_source.get(c["source_id"])
                page = quote_in_source(c["quote"], pages) if pages else None
                if page is None:
                    problems.append(f"quote not found in {c['source_id']}")
                cits.append({**c, "page": page or None})
            status = "verified" if not problems else "unverified"
            await s.merge(Rule(
                id=r["id"], agency=r["agency"], product_label=r["product_label"],
                hs_prefixes=[re.sub(r"\D", "", h) for h in r.get("hs_prefixes", [])],
                match_terms=[t.lower() for t in r.get("match_terms", [])], standard_ref=r.get("standard_ref"),
                requirement=r["requirement"], required_document=r["required_document"], citations=cits,
                status=status, notes="; ".join(problems) or None,
            ))
            report["rules"][r["id"]] = status + (f" ({'; '.join(problems)})" if problems else "")
        await s.commit()

        if provider.available:
            res = await s.execute(select(SourceChunk.id, SourceChunk.text).where(SourceChunk.embedding.is_(None)))
            rows = res.all()
            done = 0
            for i in range(0, len(rows), 10):  # commit per batch so a rate-limit stop keeps progress
                part = rows[i:i + 10]
                try:
                    vecs = await provider.embed([t for _, t in part], task_type="RETRIEVAL_DOCUMENT")
                except LLMError as e:
                    report["embedding_error"] = e.kind
                    break
                for (cid, _), v in zip(part, vecs, strict=True):
                    await s.execute(text("UPDATE source_chunks SET embedding = CAST(:v AS vector) WHERE id = :id"),
                                    {"v": str(v), "id": cid})
                await s.commit()
                done += len(part)
            report["embedded_chunks"] = done
    return report


def main() -> None:
    rep = asyncio.run(load())
    out = RULES_DIR / "load_report.json"
    out.write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print(json.dumps(rep, indent=2))


if __name__ == "__main__":
    main()
