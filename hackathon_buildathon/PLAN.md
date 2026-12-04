# PLAN — Import Document Cross-Check for Pakistan (hackathon build)

Status: **Phase 0, awaiting approval.** Date: 2026-11-24.
Source of truth: the product spec PDF, which must be saved to `docs/` (it was shared as an attachment and is not in the folder yet).

---

## 1. Goal and demo slice
Build a demo-ready vertical slice of PDF §4 workflow steps 1–9, done extremely well on the web channel:

1. Upload invoice + packing list + bill of lading.
2. Intake (type + language + image quality) → extraction (schema, per-field confidence, source region).
3. Deterministic cross-check: **blockers / warnings / Pakistan-specific** (PDF §4, exact lists below).
4. Compliance: HS code → agency → required permit, with a citation to a **retrieved, verified** passage.
5. Verdict in Urdu (and English): `clear` / `fix_first` / `hold_risk`, both conflicting values side by side.
6. Supplier fix message (English or Chinese), sent only after importer approval.
7. Corrected documents re-checked; findings close, stay open, or reopen.
8. Clearing-agent GD checklist.
9. Human override with reason on every verdict and finding; append-only audit log.

Stretch (only after the cut line): WhatsApp webhook + voice notes; label check (interface stub only).

### Cut line
| Must (demo breaks without it) | Should | Could (stretch) |
|---|---|---|
| Upload → extraction → cross-check → compliance → Urdu verdict → supplier msg approve → re-check → checklist → override + audit; auth with 2 roles; landing 3D hero with static fallback | Metrics view (latency/tokens/cost per run); dark mode; print-ready checklist | WhatsApp Cloud API webhook; voice-note intake via Gemini audio; label-check stub endpoint + UI placeholder |

## 2. Architecture

```
 Next.js (web, :3000) ──HTTPS/JSON + SSE──► FastAPI (api, :8000) ──► Postgres 16 + pgvector
        │                                       │      ▲                 (rules table, RAG chunks,
        │ signed PUT/GET URLs                   │      │                  cases, audit)
        ▼                                       ▼      │
   MinIO (S3 API)  ◄──────────────────── arq worker(s) ─┴─► Redis (queue, rate limits, SSE pub/sub, cache)
                                                │
                                                ▼
                                    LLMProvider ──► Google Gemini API (google-genai SDK)
                                    (StubProvider only in load test)
 OpenTelemetry → console exporter (dev) / OTLP → Jaeger (docker compose, optional)
```

- **Backend**: Python 3.12 (installed via `uv python install 3.12`; the machine has 3.13 only), FastAPI,
  Pydantic v2, SQLAlchemy 2 async + Alembic, arq (Redis job queue), structlog (JSON logs), OpenTelemetry.
- **Pipeline**: each case is a DAG of idempotent jobs keyed by `(case_id, document_version, stage)`.
  Extraction runs in parallel per document. Status events go to Redis pub/sub and on to an SSE endpoint.
- **Object storage**: MinIO locally, accessed through the S3 API. Uploads use presigned PUT URLs (5-minute TTL) and
  downloads use presigned GET URLs (60 s).
- **Frontend**: Next.js 15 App Router + TypeScript (strict), Tailwind v4, Framer Motion (UI) + GSAP
  ScrollTrigger (camera path), react-three-fiber + drei, next-intl (en, ur with RTL), generated API client
  from `api/openapi.yaml` (openapi-typescript + openapi-fetch).

### Components (PDF §6)
| Component | Kind | Model / impl |
|---|---|---|
| Intake | LLM | `gemini-3.5-flash-lite`, JSON schema: `doc_type`, `language`, `quality{blur, skew, legible}` |
| Extraction | LLM + vision, **no tools** | `gemini-3.8-flash`, native PDF/image input, strict response schema, per-field `{value, confidence, page, bbox, raw_text}` |
| Cross-check engine | **Pure Python** | deterministic rules, unit-normalisation (kg/MT/lbs; PCS/CTN; currency), tolerance table in config |
| Compliance | Table lookup + RAG | Structured `rules` table first. Retrieval over `source_chunks` (pgvector). `gemini-3.8-flash` explains only, with a quote that must be a verbatim span of a retrieved chunk |
| Verdict | LLM | `gemini-3.8-flash` writes Urdu/English text **from structured findings only**, followed by a value-diff gate |
| Supplier message | LLM | `gemini-3.5-flash-lite` (escalate to `gemini-3.8-flash` if the Chinese eval fails), template slots filled by code, value-diff gate |
| Re-check orchestrator | Pipeline | finding identity = hash(rule_code, field, doc_type pair). Diffs the new findings against the open ones |
| Checklist | Pipeline | deterministic render from extracted fields + findings + overrides (JSON + printable HTML/PDF) |
| Label (stub) | Interface | `POST /cases/{id}/label-check` returns `501 not_implemented`, documented |

**Model choice rationale** (verified against ai.google.dev / aistudio docs on 2026-11-24):
- `gemini-3.8-flash` (stable): 1M in / 65k out, PDF+image+audio, structured output, explicit and implicit caching.
  $0.75/$3.75 per 1M tokens until 2026-12-31, then $1.50/$7.50.
- `gemini-3.5-flash-lite` (stable): same modalities, $0.30/$2.50.
- Stronger fallback: `gemini-3.1-pro-preview` (preview, **no free tier**) or `gemini-4-carbon` (stable, no
  free tier, **no explicit caching**). Used only if the Urdu or Chinese eval fails on Flash, and only for that step.
- Embeddings: `gemini-embedding-2` with `output_dimensionality=1536` → `vector(1536)`. 3072 (the default) is above
  pgvector's 2000-dim HNSW index limit for `vector`. 1536 is one of the documented recommended sizes.
- Free-tier RPM/RPD for text models were **not published** on the docs page (it points to AI Studio).
  We will read the limits from the key's AI Studio console and set the client-side token bucket to match.
- All model names, timeouts, retries, max tokens and prices live in `backend/app/config/models.yaml`.

### Deviation to flag: local infrastructure
This machine has **no Docker, Postgres or Redis**. The planned stack assumes Docker Desktop (`docker compose up`
for postgres+pgvector, redis, minio, jaeger). If Docker cannot be installed, the fallback is managed free tiers:
Neon or Supabase (Postgres + pgvector), Upstash (Redis), and Cloudflare R2 or Supabase Storage (S3 API). Nothing in the code
changes, only `.env`. **Decision needed from you** (see §11).

## 3. Data model (Postgres)
All tenant tables carry `org_id`. Every query goes through a repository layer that requires an `org_id`. Postgres RLS
policies (`current_setting('app.org_id')`) add a second layer of defence.

```
orgs(id, name)
users(id, email, password_hash[argon2id], created_at)
memberships(user_id, org_id, role: importer|clearing_agent)
cases(id, org_id, title, importer_ntn, status, created_by, created_at)
documents(id, org_id, case_id, doc_type, language, version, supersedes_id, storage_key, sha256,
          mime, size_bytes, page_count, quality jsonb, uploaded_by, created_at)
extractions(id, document_id, schema_version, model, fields jsonb  -- {field: {value, confidence, page, bbox, raw}}
            suspicious_instructions jsonb, created_at)
findings(id, org_id, case_id, key_hash, tier: blocker|warning|pk_specific, severity, rule_code, field,
         values jsonb  -- [{document_id, doc_type, value, unit, confidence}]
         suggested_fix, status: open|closed|reopened|overridden, citation_ids uuid[],
         needs_human_review bool, first_seen_run, last_seen_run)
sources(id, url, title, number, issuer, effective_date, superseded_by, fetched_at, sha256,
        object_key, status: verified|unverified, verified_by, verified_at)
source_chunks(id, source_id, ordinal, text, sha256, embedding vector(1536))
rules(id, hs_prefix, product_label, agency: PSQCA|PTA|DRAP|FOOD, requirement, required_document,
      standard_ref, source_id, source_locator, status: verified|unverified, notes)
verdicts(id, case_id, run_id, outcome, text_ur, text_en, findings_hash, value_diff_ok, model, created_at)
supplier_messages(id, case_id, language, body, finding_ids uuid[], recipient_id, status: draft|approved|sent,
                  approved_by, approved_at, sent_at, value_diff_ok)
supplier_contacts(id, org_id, name, email, whatsapp, allowlisted bool)
checklists(id, case_id, run_id, payload jsonb, created_at)
overrides(id, org_id, target_type, target_id, from_value, to_value, reason, user_id, created_at)
runs(id, case_id, trigger: upload|recheck, started_at, finished_at, status)
llm_calls(id, run_id, stage, model, latency_ms, input_tokens, output_tokens, cached_tokens, cost_usd,
          status, error_class, attempt)
audit_log(id, org_id, actor_id, action, target_type, target_id, payload jsonb, prev_hash, hash, at)
         -- append-only (no UPDATE/DELETE grant), hash-chained
```

## 4. Cross-check (deterministic) — exactly PDF §4 tiers
**Blockers**: consignee name vs importer NTN (the consignee on the B/L and invoice must match the case's importer;
NTN must appear and match), quantities and units, gross and net weight, package counts, invoice value and
currency, ports (loading and discharge), Incoterms, container and seal numbers.
**Warnings**: vague goods descriptions (generic-term list + min token length), missing HS code, date
inconsistencies (invoice date ≤ B/L on-board date, etc.), Incoterms that do not fit freight terms
(e.g. FOB with "freight prepaid", CFR/CIF with "freight collect").
**Pakistan-specific**: product needs a PSQCA, PTA or DRAP approval (from the `rules` table by HS prefix), the
certificate number appears and matches the product and consignee, and the description and HS code match what
the permit covers.

Every finding has: severity, **both conflicting values**, source document for each, suggested fix, rule code.
A low-confidence field (below `0.80`, configurable) involved in a comparison produces a `needs_human_review` finding.
It never produces a silent pass and never a silent fail.

## 5. Rules data strategy (no invented regulations)
Probe results (2026-11-24, automated fetch):
- ✅ `psqca.com.pk` compulsory list page (about 176 items with PS numbers and PDF links). It is served over **http only**
  and carries **no effective dates**. Only one row shows HS codes (CFL lamps).
- ✅ `dra.gov.pk` import/export pages + guideline PDFs (2022–2023).
- ✅ `fbr.gov.pk/sros` (customs SRO listing pages exist; contents not yet fetched).
- ✅ `psw.gov.pk/psqca` (describes HS-code-based LPCO processing; no table).
- ✅ `pta.gov.pk` home (type-approval URL was 404; `/approved-equipments` to try next).
- ✅ `pfa.gop.pk` (food-laws page to fetch next).
- ❌ `commerce.gov.pk` returns **403**, so the **Import Policy Order 2022** and its appendices (which link HS codes
  to PSQCA compulsory items) cannot be fetched automatically. **You will need to download it manually.**

Approach:
1. The `pk-rules-ingest` skill fetches each source, stores the raw bytes in object storage, records URL, title,
   number, effective date (only if printed in the source), fetch date and SHA-256, chunks the text and embeds it.
2. Candidate categories (final list depends on what verifies; target 5–8): PSQCA electrical appliances such as
   kettles and refrigerators; PSQCA lamps (the row that carries HS codes); PSQCA food items such as juices and infant
   food; PTA mobile/radio devices; DRAP finished drugs and medical devices. Each `rules` row cites
   `source_id` + `source_locator` (page or row).
3. **HS-prefix mapping is only `verified` if a fetched official source states it** (Import Policy Order
   appendix, PSW tariff, or the PSQCA row itself). Otherwise the row is `unverified`, and the product shows
   "cannot confirm, needs human review" instead of stating a requirement.
4. The `rules-verifier` subagent re-fetches each source, checks the hash and checks that the locator text supports
   the row. A clearing-agent review (you supply) upgrades `verified_by`.
5. Effective-date gate: a passage can be cited only if `status=verified`, `superseded_by IS NULL`, and
   `effective_date IS NULL OR effective_date <= today`. When the date is unknown, the UI labels it "effective date not stated in source".

## 6. Anti-hallucination design
- **Extraction**: strict response schema, temperature 0, per-field confidence + bbox. Server-side Pydantic validation
  (failure → one retry with the validation error → otherwise mark the doc `extraction_failed`).
- **Cross-check**: code only. The LLM never decides a mismatch.
- **Compliance**: requirement comes from the `rules` table. The LLM only (a) proposes an HS code if missing (shown as
  a low-confidence suggestion, never auto-accepted) and (b) selects a supporting **verbatim quote** from the retrieved chunks.
  **Citation-faithfulness check**: the quote must be an exact substring of a retrieved verified chunk (deterministic),
  plus an LLM-judge entailment check in eval. If the top retrieval score is below the threshold or the check fails,
  the output is "cannot confirm, needs human review".
- **Value-diff gate** on verdict and supplier text: extract every number, unit, ID, code and party name from the text.
  Normalise Urdu/Eastern-Arabic digits (`۰–۹`, `٠–٩`) and Chinese full-width digits to ASCII, then check that each
  token is in the set of values in the structured findings, and that every finding's key values appear.
  On failure, regenerate once, then fall back to a deterministic template text. The result is always logged.

## 7. Prompt-injection and security baseline
- All document bytes, OCR text, supplier replies and WhatsApp messages are **untrusted data**.
- Prompts: a fixed system instruction. Untrusted content goes in a separate user part wrapped in
  `<untrusted_document nonce=RANDOM>…</untrusted_document nonce=RANDOM>`. The model is told content inside is data.
  Extraction and intake calls have **no tools** and a response schema.
- The extraction schema has a `suspicious_instructions[]` field, and a regex/heuristic detector runs alongside it (EN + ZH +
  UR patterns, white-on-white / tiny-font text from PDF text layer vs render diff). Hits become a warning finding and
  are never followed.
- Outbound: supplier messages go only to `supplier_contacts.allowlisted=true`, after `approved` by an importer, and
  bodies are built from finding values plus the LLM phrasing that passed the value-diff gate. For the demo, "send" = email via SMTP
  if configured, otherwise "copy + wa.me link" with the status recorded. **No auto-send.**
- AuthN: email + password (argon2id), short-lived JWT access token in an httpOnly SameSite=Lax cookie, CSRF
  double-submit token on mutating requests. AuthZ: role checks per route (importer: upload, approve, override
  own-case; clearing_agent: read cases shared to org, checklist, override with reason). Tenant isolation is
  enforced in repositories + RLS.
- Uploads: allowlist `application/pdf`, `image/jpeg`, `image/png`, `image/webp` checked by magic bytes; max 15 MB
  per file, 30 pages; re-encode images (strips EXIF and polyglots); PDF parsed with a page limit and no JS.
- Rate limiting (Redis token bucket) per user and IP. Input validation with Pydantic on every route. Security headers
  (CSP, HSTS in prod, frame-ancestors none).
- Secrets only from env. `.env` is gitignored. A pre-commit hook runs **gitleaks**. `pip-audit` + `npm audit` run in CI and `make security`.
- Mapping to the OWASP Top 10 and OWASP LLM Top 10 is in `reports/THREAT_MODEL.md` (final phase).

## 8. Latency budgets (p95, real Gemini, 3 documents of ≤3 pages)
| Stage | Budget | Notes |
|---|---|---|
| Upload → `received` event | 1.0 s | presigned PUT, then a `finalize` call |
| Intake per doc (parallel) | 2.5 s | Flash-Lite, image downscaled to ≤1600 px long edge |
| Extraction per doc (parallel) | 10 s | Flash, PDF native; first field events streamed |
| Cross-check | 50 ms | pure Python |
| Compliance | 3 s | cached rule lookup (Redis), 1 LLM call for quote selection |
| Verdict (first token / full) | 2 s / 7 s | streamed to UI |
| **Upload → verdict (end to end)** | **≤ 22 s** | target; the UI shows streamed progress throughout |
| Supplier message draft | 5 s | |
| Re-check (1 corrected doc) | ≤ 14 s | only changed docs re-extracted |
| API reads (case view) | 150 ms | p95 under the load test |

Resilience: per-call timeout (config), up to 3 retries with jittered exponential backoff on 429/5xx/timeout
(respecting `Retry-After`), a circuit breaker per model (open after 5 consecutive failures for 30 s), idempotent
jobs, and a client-side token bucket sized to the key's quota. Every call is recorded in `llm_calls`, which feeds `/metrics` view.

## 9. Evals and quality gates (PDF §7 targets)
`make eval` runs:
| Eval | Data | Target |
|---|---|---|
| Intake doc-type accuracy | synthetic messy set (+ real if provided) | ≥95% |
| Extraction key-field exact match | synthetic PDFs + photo-degraded renders, EN + ZH | ≥95% |
| Extraction calibration | same | low-confidence error rate > high-confidence error rate (reported as reliability bins) |
| Cross-check blocker recall | planted-error manifest | ≥98% (weighted ×5 vs false alarms) |
| Cross-check false positives | clean sets | <5% |
| Rule mapping accuracy | expert-labelled cases (needs your clearing agent) | ≥90% |
| Citation faithfulness | all compliance outputs | 100% |
| Retrieval hit rate | labelled query → source | ≥90% |
| Verdict value-diff + Urdu clarity | automated gate + native reviewer | 100% gate; reviewer pass |
| Supplier msg fact accuracy / ZH quality | automated + native reviewer | 100%; reviewer pass |
| Re-check loop | scripted fix scenarios | all resolve correctly |

Synthetic fixtures are generated by `tests/fixtures/synthetic/generate.py` (reportlab + Pillow degradation: blur,
rotation, JPEG artefacts, perspective). Each set carries `manifest.json` with the ground truth and planted errors (wrong
weight, Incoterm mismatch, quantity, value, missing permit, wrong HS code, injection payloads).
Fixtures **never** load at runtime: a test asserts that no `app/` module imports or reads `tests/`.
**Honesty note:** synthetic-only numbers are labelled as such. The ≥95% extraction claim on real documents needs your 30–50 redacted docs.

Other gates: `pytest` (unit + integration against real Postgres/Redis/MinIO), `ruff`, `mypy --strict`
(app), `eslint`, `tsc --noEmit`, Playwright end-to-end of the full demo journey, `autocannon` load test (stub LLM,
`LLM_PROVIDER=stub` refused unless `APP_ENV=loadtest`): 50 connections, 30 s; pass if p95 < 150 ms reads,
p95 < 400 ms writes, errors < 1%. A separate real-LLM benchmark (10 runs) reports p50/p95 per stage. Lighthouse
mobile + desktop on `/` and `/cases/[id]`.

## 10. Demo scenario (3 minutes)
1. Landing: scroll the container-ship cutaway through 4 chapters, which docks into the dropzone. (20 s)
2. Log in as importer, create a case, drop 3 PDFs of a **synthetic labelled demo set** (planted: net weight
   mismatch, Incoterm FOB vs "freight prepaid", quantity 1,200 vs 1,250 CTN, a product needing PSQCA with no certificate).
   Status streams. (40 s)
3. Findings: three tiers, side-by-side values, a low-confidence field flagged. Click the citation, which shows the source
   passage, URL, fetch date and hash. (30 s)
4. Urdu verdict "fix first" (toggle EN). Show that the value-diff gate passed. (15 s)
5. Supplier message in Chinese, approve, "sent" (allowlisted contact). (20 s)
6. Upload corrected packing list: 3 close, 1 stays open; override it with a reason. (30 s)
7. Switch to the clearing-agent account and view the GD checklist; open the audit log and metrics view. (25 s)
Fallback: pre-recorded video plus a pre-seeded case **created by actually running the pipeline**
(recorded LLM outputs are not replayed in the UI).

> Demo-set honesty: the demo uses synthetic documents from `tests/fixtures/synthetic/` uploaded through the real UI.
> They are inputs, not runtime mock data, and the demo says they are synthetic.

## 11. What I need from you (single list)
1. **Your time budget** ("[X] hours" was left blank). Until you answer I'll pace for **24 hours**.
2. **Infrastructure**: install Docker Desktop (recommended), or approve the managed free tiers (Neon/Supabase + Upstash + R2).
3. **Spec PDF**: save it as `docs/Import_Document_Cross-Check_for_Pakistan_Product_and_Build_Plan.pdf`.
4. **`GEMINI_API_KEY`** in `.env`, and tell me if it is **free or paid tier** (Pro-class fallbacks have no free tier).
5. **Import Policy Order 2022 + appendices** (commerce.gov.pk blocks automated fetch). Download the PDF(s) and drop them in
   `data/sources/manual/`. I will hash and register them with the URL you got them from.
6. **Real redacted documents** (30–50) in `tests/fixtures/real_redacted/`, or tell me none are available.
7. **Reviewers**: a clearing agent for the rules table, a native Urdu reader, and a native Chinese reader (even 15 minutes each).
8. **Outbound demo**: SMTP credentials and one allowlisted test address, or accept "copy + wa.me link" for the demo.
9. **MCP servers** to install: Context7 (current docs), Playwright MCP (browser testing), GitHub MCP (only if you
   want a remote repo). Commands are in `CLAUDE.md`.
10. **Lighthouse/Playwright** need Chrome/Chromium. Playwright can install its own copy; confirm that's OK.
11. `npx` errors on this machine ("Could not determine Node.js install directory"). Likely a broken npm prefix.
    I'll use `npm exec` / local devDependencies, but you may want to repair the Node install.

## 12. Risks
| Risk | Mitigation |
|---|---|
| Rules sources lack HS mapping / dates | mark `unverified`; show "needs human review"; ask for Import Policy Order PDF |
| No Docker locally | managed free tiers fallback |
| Free-tier Gemini rate limits during demo | token bucket + backoff; pre-run the demo case; paid key recommended |
| Phone-photo / Chinese extraction accuracy unknown (PDF §8) | per-field confidence → human review; eval reports honestly |
| Urdu Nastaliq rendering/perf | self-hosted subset font, `<bdi>` for values |
| 3D perf hurting Lighthouse | lazy chunk, poster fallback, no 3D on app pages |
| Preview models changing | model IDs in config; Flash stable as default |

## 13. Build order and worktrees
0. Foundation: repo, compose, config, auth, tenancy, audit, storage, LLMProvider (+ real Gemini smoke test), CI hooks.
1. Intake + extraction (+ synthetic fixture generator, extraction evals).
2. Cross-check engine (+ recall/FP evals).
3. Rules ingest + compliance + RAG (+ faithfulness/retrieval evals).
4. Verdict (+ value-diff gate, Urdu eval).
5. Supplier message (+ ZH eval) → 6. Re-check + checklist + overrides.
7. Frontend polish (parallel from step 0 in `../hackathonn-web` worktree against `api/openapi.yaml`).
8. Hardening: injection suite, tenant tests, load, Lighthouse, Playwright, threat model, reports.
Final 20% of time: feature freeze, full suites, README, eval report, demo script, fallback video instructions.

Each module ends with tests + lint + types green, `reports/<module>.md`, and a commit.

## 14. Note on Plan Mode
The harness's Plan Mode blocks file writes, but you asked for PLAN.md, the OpenAPI contract, DESIGN_SPEC.md and CLAUDE.md as
files. I wrote only these planning documents (plus `.gitignore` / `.env.example` / STATUS) and **no product code**.
I am stopping here for your approval.

## 15. Deviations recorded during build
- **No Docker on this machine**: Postgres 16 + pgvector 0.6.2 run embedded via `pgserver` (data/pg). Redis/arq replaced by a
  Postgres job queue (`FOR UPDATE SKIP LOCKED`) and an events table for SSE. MinIO replaced by local storage with HMAC-signed,
  expiring URLs (same API shape as presigned URLs). Alembic replaced by an idempotent `app.migrate` script.
- **Rules source**: PSQCA HS mapping comes from the PSW circular C. No. PSW/Dom/407 (Annex A updated, Appendix N of the IPO),
  which made a verified HS->PSQCA table possible without the blocked commerce.gov.pk.
- **English verdict** is a deterministic template; only Urdu (and supplier EN/ZH) wording uses the LLM.
