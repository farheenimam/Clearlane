<p align="center">
  <img src="web/src/app/icon.svg" alt="Clearlane logo" width="72">
</p>

# Clearlane — Import Document Cross-Check for Pakistan

Clearlane helps Pakistani importers and clearing agents catch document mismatches and permit issues **before** a
Goods Declaration (GD) is filed. It checks commercial invoices, packing lists, and bills of lading, then gives
an auditable, human-reviewable result.

<p align="center">
  <img src="reports/screens/overview.png" alt="Clearlane dashboard overview" width="100%">
</p>

## Problem and solution

Import clearance depends on several documents agreeing with one another and satisfying applicable permit rules.
Manual review is time-consuming, and a missed mismatch or missing approval can delay a shipment.

Clearlane extracts shipment details, compares documents, and checks its Pakistan rules library (PSQCA, PTA, and
DRAP) with citations to official source text. It flags blockers and warnings, drafts supplier correction requests
in English or Chinese, and prepares a GD checklist. Verdicts and findings remain reviewable and overridable by a
human; actions are audited.

## Team

- Farheen Imam
- Arisha Mumtaz

## Agent structure

| Stage | Responsibility | Implementation |
|---|---|---|
| Intake | Identify each document and its language | Gemini |
| Extraction | Read document fields and attach confidence | Gemini vision |
| Cross-check | Compare extracted values and find blockers or warnings | Deterministic Python rules; no LLM |
| Compliance | Match Pakistan permit rules and provide citations | Rules table and retrieval (RAG) |
| Verdict | Decide clear / fix first / hold risk and write the Urdu summary | Outcome by code; Gemini text behind a value-diff check |
| Supplier message | Draft a correction request in English or Chinese | Gemini with value checks; sent only after approval |
| Re-check | Compare corrected documents with previous findings | Pipeline and deterministic finding states |
| GD checklist | Pre-fill the clearing agent's checklist | Deterministic Python |

Agent code lives in `backend/app/agents/`; the pipeline coordinates the stages.

<p align="center">
  <img src="Clearlane_Agent_Workflow_Progression.gif" alt="Demo">
</p>

## Models used

The project uses Google's Gemini models, selected per stage and configured in `backend/app/config/models.yaml`.
Gemini 3.8 Flash is the primary model for extraction, compliance, verdicts, and judging, with Gemini 3.6 Flash
and Gemini 3.5 Flash Lite as configured fallbacks. Intake and supplier-message drafting use Gemini 3.5 Flash Lite
with Gemini 3.6 Flash as fallback. Embeddings are configured to use Gemini Embedding 2. Deterministic cross-checks
and checklist generation do not use a model.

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

<p align="center">
  <img src="clearlane_agent_workflow_animated.svg" alt="Clearlane agent workflow">
</p>

## Folders

```
backend/   FastAPI API, agents, pipeline, tests, evals   (Python 3.12)
web/       Clearlane dashboard                          (Next.js 15)
import-landing/  Clearlane landing page                 (Next.js)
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
