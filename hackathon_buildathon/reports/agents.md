# Module report: agents (backend)

## Built
| Component (PDF §6) | File | Type |
|---|---|---|
| Intake | app/agents/intake.py | Gemini Flash-Lite, schema output, + deterministic blur check |
| Extraction | app/agents/extraction.py | Gemini Flash vision, strict schema, per-field confidence + bbox, no tools |
| Cross-check engine | app/agents/crosscheck/ | pure Python: 15 blocker rules, 7 warning rules, ISO 6346 check digits, unit conversion |
| Compliance | app/agents/compliance.py + app/rag/ | rules table first, hybrid FTS+vector retrieval, citation-faithfulness check, "cannot confirm" path |
| Verdict | app/agents/verdict.py | outcome decided by code; Urdu by Gemini behind value-diff gate; template fallback |
| Supplier message | app/agents/supplier.py | EN/ZH, value-diff gate, template fallback; approval enforced in API |
| Re-check | app/agents/recheck.py + pipeline | stable finding keys; closed / still open / reopened / new |
| Checklist | app/agents/checklist.py | deterministic GD checklist (JSON + printable HTML) |
| Label | app/agents/label.py | interface stub only |
| Safety | app/agents/injection.py, valuediff.py, preprocess.py | EN/ZH/UR injection detector, nonce-delimited untrusted blocks, magic-byte + PDF active-content checks |

## Rules data (all from fetched official sources, 2026-11-24)
11 rules, all `verified` (quote found verbatim in source text): 8 PSQCA (PSW circular C. No. PSW/Dom/407, Annex A updated,
w.e.f. 2024-01-03), 1 PTA (Type Approval FAQs 2025), 2 DRAP (guideline QALT/GL/IE/003, effective 2022-04-30).
No clearing-agent review yet (`reviewed_by` null). Not covered: Food Authority rules (PFA site had no fetchable rule text),
full Import Policy Order 2022 (commerce.gov.pk returns 403).

## Tests
58 passed (unit + integration on real Postgres 16/pgvector): `pytest -q`. Lint: ruff clean.
LLM paths are tested with a TEST-ONLY fake provider because no GEMINI_API_KEY is set yet. Real Gemini calls are NOT yet verified.

## Honest gaps
- Embeddings not built (needs key); retrieval currently full-text only.
- mypy not run yet (ruff binary locked by antivirus delayed tooling).
