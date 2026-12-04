# Clearlane — Import Document Cross-Check for Pakistan

Checks an importer's supplier documents (commercial invoice, packing list, bill of lading) **before** the Goods
Declaration is filed. It reads the documents, cross-checks them against each other, checks Pakistan permit rules
(PSQCA, PTA, DRAP) with citations to official sources, gives a verdict in Urdu (clear / fix first / hold risk),
drafts a fix request to the supplier in English or Chinese, re-checks corrected documents and hands the clearing
agent a pre-filled GD checklist. Every verdict and finding can be overridden by a human, and every action is audited.

## How it works

```
Upload (web) ─► Intake ─► Extraction ─► Cross-check ─► Compliance ─► Verdict ─► Checklist
                (Gemini)   (Gemini,      (pure code:     (rules table   (outcome by code,
                           per-field     blockers +      + RAG, verbatim Urdu by Gemini
                           confidence)   warnings)       citations)      behind a value check)
                                                    │
                     Supplier message (EN/ZH, sent only after approval) ─► corrected docs ─► Re-check
```

| Agent | File |
|---|---|
| Intake | `backend/app/agents/intake.py` |
| Extraction | `backend/app/agents/extraction.py` |
| Cross-check engine | `backend/app/agents/crosscheck/` |
| Compliance + RAG | `backend/app/agents/compliance.py`, `backend/app/rag/` |
| Verdict | `backend/app/agents/verdict.py` |
| Supplier message | `backend/app/agents/supplier.py` |
| Re-check | `backend/app/agents/recheck.py` |
| GD checklist | `backend/app/agents/checklist.py` |
| Label check (later phase, stub) | `backend/app/agents/label.py` |

Safety rails: the cross-check is deterministic code (no LLM); LLM text must pass a value-diff check (no changed
numbers, names or IDs); compliance flags quote official text verbatim or say "cannot confirm, needs human review";
uploaded documents are treated as untrusted (prompt-injection detection in EN/ZH/UR).

## Folders

```
backend/   FastAPI API, agents, pipeline, tests, evals   (Python 3.12)
web/       Clearlane dashboard                          (Next.js 15)
data/rules/  official sources (raw files + hashes) and the rules table
tests/fixtures/synthetic/  SYNTHETIC test documents with planted errors (never used at runtime)
reports/   module reports, real Gemini run, screenshots
api/openapi.yaml  API contract
```

## First-time setup (Windows)

Requirements: Python via [uv](https://docs.astral.sh/uv/), Node.js 20+. No Docker needed — Postgres 16 + pgvector
runs embedded (`data/pg`).

```powershell
cd C:\Users\hp\Desktop\hackathonn
copy .env.example .env            # then put your key in .env:  GEMINI_API_KEY=...

# backend
cd backend
$env:UV_PROJECT_ENVIRONMENT="$HOME\.venvs\importcheck"   # antivirus-safe venv location on this machine
uv sync
uv run python -m app.migrate        # create tables
uv run python -m app.ingest.load    # load rules + embed official sources

# frontend
cd ..\web
npm install
npm run build
```

## Start

```powershell
cd C:\Users\hp\Desktop\hackathonn
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

The launcher waits for `http://127.0.0.1:8000/healthz` before starting the dashboard. If it times out, check the
API window for a database, migration, or configuration error; the dashboard's `/v1` proxy cannot connect until the API is listening.
If the API or dashboard is already responding, the launcher reuses it instead of starting another server on the same port.

Or manually, in two terminals:

```powershell
# terminal 1 — API on :8000
# Run this only if no API is already listening on port 8000.
cd backend
& "$HOME\.venvs\importcheck\Scripts\python.exe" -m uvicorn app.main:app --port 8000

# terminal 2 — dashboard on :3000
cd web
npm start
```

Open http://localhost:3000, create an account (or use the demo user below). API docs: http://127.0.0.1:8000/v1/docs

> After changing frontend code: stop `npm start`, run `npm run build`, start again, and hard-refresh the browser
> (Ctrl+Shift+R). Rebuilding while the server runs breaks styles.

## Try it (end-to-end test)

With both servers running:

```powershell
python scripts/demo_flow.py --recheck
```

It signs in as `demo.importer@example.com` / `demo-password-123`, creates a shipment, uploads the synthetic demo
documents, waits for the real pipeline and prints the findings. Expected: `hold_risk` with net weight, quantity,
Incoterm/freight and missing PSQCA Release Order; after the corrected packing list, 2 findings close. Open the link
it prints to see the shipment in the dashboard.

## Tests

```powershell
cd backend
& "$HOME\.venvs\importcheck\Scripts\python.exe" -m pytest -q     # 63 tests: agents, API, tenant isolation, uploads
& "$HOME\.venvs\importcheck\Scripts\python.exe" -m evals.real_e2e # all agents with real Gemini
cd ..\web
npm run typecheck
```

## Rules data (honest scope)

11 rules, each quoting an official source fetched on 2026-11-24 with SHA-256: 8 PSQCA items (PSW circular
C. No. PSW/Dom/407, Appendix N of the Import Policy Order, w.e.f. 2024-01-03), PTA type approval (PTA FAQs 2025),
DRAP medical devices and finished drugs (guideline QALT/GL/IE/003). Not covered: Food Authority rules and the full
Import Policy Order (commerce.gov.pk blocks automated download). Rules still need a clearing-agent review.

## Known limits

- Gemini can return 503 "high demand"; the pipeline retries and falls back across models, but documents may be
  marked unreadable if all models stay busy. Run the demo once before presenting.
- Accuracy is measured on synthetic documents only; real scanned or photographed documents are not yet tested.
- Rate limiting is in-memory (single server).
