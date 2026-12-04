"""Hybrid retrieval over official source chunks.

Only chunks from citable sources are returned: status=verified, not superseded, effective_date <= today
(or not printed). Scores: Postgres full-text rank (always) blended with pgvector cosine similarity when the
chunk has an embedding and a query embedding is available.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.llm.provider import LLMProvider


@dataclass
class Hit:
    chunk_id: str
    source_id: str
    page: int | None
    text: str
    score: float


ELIGIBLE = """
  s.status = 'verified' AND s.superseded_by IS NULL
  AND (s.effective_date IS NULL OR s.effective_date <= :today)
"""


def _ts_query(q: str) -> str:
    words = [w for w in re.findall(r"[A-Za-z0-9]{3,}", q.lower())][:12]
    return " | ".join(words) if words else "nothing_to_match"


async def search(session: AsyncSession, query: str, k: int = 5, provider: LLMProvider | None = None,
                 source_ids: list[str] | None = None, today: date | None = None) -> list[Hit]:
    params: dict[str, object] = {"q": _ts_query(query), "k": k * 4, "today": today or date.today()}
    src_filter = ""
    if source_ids:
        src_filter = "AND c.source_id = ANY(:sids)"
        params["sids"] = source_ids
    rows = (await session.execute(text(f"""
        SELECT c.id::text, c.source_id, c.page, c.text,
               ts_rank_cd(c.tsv, to_tsquery('simple', :q)) AS fts
        FROM source_chunks c JOIN sources s ON s.id = c.source_id
        WHERE {ELIGIBLE} {src_filter} AND c.tsv @@ to_tsquery('simple', :q)
        ORDER BY fts DESC LIMIT :k"""), params)).all()
    hits = {r[0]: Hit(r[0], r[1], r[2], r[3], min(1.0, float(r[4]) * 5)) for r in rows}
    if provider is not None and provider.available:
        try:
            qv = (await provider.embed([query], task_type="RETRIEVAL_QUERY"))[0]
            params["v"] = str(qv)
            vrows = (await session.execute(text(f"""
                SELECT c.id::text, c.source_id, c.page, c.text, 1 - (c.embedding <=> CAST(:v AS vector)) AS sim
                FROM source_chunks c JOIN sources s ON s.id = c.source_id
                WHERE {ELIGIBLE} {src_filter} AND c.embedding IS NOT NULL
                ORDER BY c.embedding <=> CAST(:v AS vector) LIMIT :k"""), params)).all()
            for r in vrows:
                sim = float(r[4])
                if r[0] in hits:
                    hits[r[0]].score = 0.4 * hits[r[0]].score + 0.6 * sim
                else:
                    hits[r[0]] = Hit(r[0], r[1], r[2], r[3], 0.6 * sim)
        except Exception:  # noqa: S110 - vector leg is best-effort
            pass  # vector leg is best-effort; FTS results still stand
    return sorted(hits.values(), key=lambda h: h.score, reverse=True)[:k]
