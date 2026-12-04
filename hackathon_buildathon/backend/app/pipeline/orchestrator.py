"""Pipeline orchestration (PDF section 4 workflow, steps 2-6 and 8-9).

process_document: intake -> extraction (per document, run in parallel by the worker pool)
analyze_case:     cross-check -> compliance -> re-check merge -> verdict -> checklist  (once all docs are read)
Every stage emits status events (received/reading/checking/done/failed) and records latency/tokens/cost.
"""
from __future__ import annotations

import time
import uuid
from datetime import UTC, date, datetime
from typing import Any

import structlog
from sqlalchemy import select, update

from app import audit, storage
from app.agents.checklist import build_checklist
from app.agents.compliance import run_compliance
from app.agents.crosscheck.engine import CaseContext, DocInput, run_crosscheck
from app.agents.extraction import run_extraction
from app.agents.intake import run_intake
from app.agents.preprocess import UploadRejected, prepare
from app.agents.recheck import merge
from app.agents.schemas import FindingDraft, FindingValue, Severity, Tier
from app.agents.verdict import write_verdict
from app.config.settings import get_settings, stage_config
from app.db import system_session
from app.llm.factory import get_provider
from app.llm.provider import CallRecorder, LLMError
from app.models import Case, Checklist, Document, Extraction, Finding, LLMCall, Run, Verdict
from app.pipeline.queue import emit, enqueue

log = structlog.get_logger()
TERMINAL_DOC = {"extracted", "extraction_failed", "rejected"}


def recorder_for(org_id: uuid.UUID, case_id: uuid.UUID, run_id: uuid.UUID | None = None,
                 document_id: uuid.UUID | None = None) -> CallRecorder:
    async def rec(row: dict[str, Any]) -> None:
        async with system_session() as s, s.begin():
            s.add(LLMCall(org_id=org_id, case_id=case_id, run_id=run_id, document_id=document_id, **row))
    return rec


async def record_stage(org_id: uuid.UUID, case_id: uuid.UUID, run_id: uuid.UUID | None, stage: str,
                       started: float) -> None:
    await recorder_for(org_id, case_id, run_id)({
        "stage": stage, "model": None, "latency_ms": int((time.monotonic() - started) * 1000), "input_tokens": 0,
        "output_tokens": 0, "cached_tokens": 0, "cost_usd": 0.0, "attempts": 1, "status": "ok", "error_class": None,
    })


# ------------------------------------------------------------------ per-document
async def process_document(payload: dict[str, Any]) -> None:
    doc_id = uuid.UUID(payload["document_id"])
    settings = get_settings()
    provider = get_provider()
    async with system_session() as s, s.begin():
        doc = await s.get(Document, doc_id)
        if doc is None or doc.status in TERMINAL_DOC:
            return  # idempotent
        org_id, case_id = doc.org_id, doc.case_id
        doc.status = "reading"
        await emit(s, org_id, case_id, "intake", "reading", document_id=doc_id)
        data = storage.get_bytes(doc.storage_key)
        declared = doc.declared_type

    rec = recorder_for(org_id, case_id, None, doc_id)
    try:
        prep = prepare(data, settings.max_pdf_pages, settings.max_upload_bytes)
    except UploadRejected as e:
        async with system_session() as s, s.begin():
            await s.execute(update(Document).where(Document.id == doc_id).values(status="rejected", error=str(e)))
            await emit(s, org_id, case_id, "intake", "failed", str(e), document_id=doc_id)
        await _maybe_analyze(case_id)
        return

    try:
        intake = await run_intake(provider, prep, rec)
        doc_type = intake.doc_type.value
        if declared and declared != "unknown" and (doc_type == "unknown" or intake.confidence < 0.6):
            doc_type = declared
        async with system_session() as s, s.begin():
            await s.execute(update(Document).where(Document.id == doc_id).values(
                doc_type=doc_type, language=intake.language, page_count=prep.page_count,
                quality={"legible": intake.legible, "blur": intake.blur, "skew_deg": intake.skew_deg}))
            await emit(s, org_id, case_id, "extraction", "reading", f"{doc_type} ({intake.language})",
                       document_id=doc_id)
        outcome = await run_extraction(provider, prep, doc_type, rec)
    except LLMError as e:
        if e.retryable and payload.get("_attempt", 1) < payload.get("_max", 1):
            async with system_session() as s, s.begin():  # back to the queue: the job retries with backoff
                await s.execute(update(Document).where(Document.id == doc_id).values(status="received", error=e.kind))
                await emit(s, org_id, case_id, "extraction", "retrying", f"{e.kind} — model busy, retrying",
                           document_id=doc_id)
            raise
        async with system_session() as s, s.begin():
            await s.execute(update(Document).where(Document.id == doc_id).values(
                status="extraction_failed", error=e.kind))
            await emit(s, org_id, case_id, "extraction", "failed", e.kind, document_id=doc_id)
        await _maybe_analyze(case_id)
        return

    async with system_session() as s, s.begin():
        s.add(Extraction(
            org_id=org_id, document_id=doc_id, model=outcome.model or str(stage_config("extraction")["model"]),
            fields=outcome.extraction.model_dump(exclude={"suspicious_instructions"}),
            suspicious_instructions=[{"rule": h.rule, "excerpt": h.excerpt} for h in outcome.injection_hits],
        ))
        await s.execute(update(Document).where(Document.id == doc_id).values(status="extracted"))
        await emit(s, org_id, case_id, "extraction", "done", document_id=doc_id)
    await _maybe_analyze(case_id)


async def _maybe_analyze(case_id: uuid.UUID) -> None:
    async with system_session() as s, s.begin():
        docs = (await s.execute(select(Document).where(Document.case_id == case_id,
                                                       Document.superseded.is_(False)))).scalars().all()
        if not docs or any(d.status not in TERMINAL_DOC for d in docs):
            return
        versions = ",".join(sorted(f"{d.id}:{d.status}" for d in docs))
        key = f"analyze:{case_id}:{uuid.uuid5(uuid.NAMESPACE_URL, versions)}"
        trigger = "recheck" if any(d.version > 1 for d in docs) else "upload"
        await enqueue(s, "analyze_case", {"case_id": str(case_id), "trigger": trigger}, key)


# ------------------------------------------------------------------ per-case analysis
def _injection_findings(docs: list[tuple[Document, Extraction]]) -> list[FindingDraft]:
    out = []
    for d, ex in docs:
        hits = ex.suspicious_instructions or []
        if hits:
            out.append(FindingDraft(
                tier=Tier.warning, severity=Severity.medium, rule_code="SEC.INJECTION.DETECTED", field="document",
                title="Document contains instruction-like text aimed at automated systems (ignored)",
                values=[FindingValue(document_id=str(d.id), doc_type=d.doc_type, value=hits[0]["excerpt"][:160])],
                suggested_fix="The text was ignored. Ask the supplier why it is in the document; review the "
                "document manually.", needs_human_review=True,
            ))
    return out


async def analyze_case(payload: dict[str, Any]) -> None:
    case_id = uuid.UUID(payload["case_id"])
    provider = get_provider()
    settings = get_settings()
    async with system_session() as s, s.begin():
        case = await s.get(Case, case_id)
        if case is None:
            return
        org_id = case.org_id
        run = Run(org_id=org_id, case_id=case_id, trigger=payload.get("trigger", "upload"), status="running")
        s.add(run)
        await s.flush()
        run_id = run.id
        case.status = "processing"
        rows = (await s.execute(
            select(Document, Extraction).join(Extraction, Extraction.document_id == Document.id)
            .where(Document.case_id == case_id, Document.superseded.is_(False))
        )).all()
        failed = (await s.execute(select(Document).where(
            Document.case_id == case_id, Document.superseded.is_(False),
            Document.status.in_(["extraction_failed", "rejected"])))).scalars().all()
        await emit(s, org_id, case_id, "crosscheck", "checking", run_id=run_id)
        case_ctx = {"id": str(case.id), "title": case.title, "importer_name": case.importer_name,
                    "importer_ntn": case.importer_ntn}

    docs = [DocInput(str(d.id), d.doc_type, ex.fields) for d, ex in rows]
    t0 = time.monotonic()
    ctx = CaseContext(importer_name=case_ctx["importer_name"], importer_ntn=case_ctx["importer_ntn"],
                      today=date.today(), low_conf=settings.low_confidence_threshold)
    drafts = run_crosscheck(docs, ctx) + _injection_findings([(d, ex) for d, ex in rows])
    for d in failed:
        drafts.append(FindingDraft(
            tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.DOC.UNREADABLE", field="document",
            title=f"Could not read {d.filename}", values=[FindingValue(document_id=str(d.id), doc_type=d.doc_type,
                                                                        value=d.error)],
            suggested_fix="Upload a clearer scan or the original PDF.", needs_human_review=True))
    await record_stage(org_id, case_id, run_id, "crosscheck", t0)

    t1 = time.monotonic()
    async with system_session() as s:
        await emit(s, org_id, case_id, "compliance", "checking", run_id=run_id)
        await s.commit()
        drafts += await run_compliance(s, docs, case_ctx["importer_name"], provider,
                                       recorder_for(org_id, case_id, run_id))
    await record_stage(org_id, case_id, run_id, "compliance", t1)

    async with system_session() as s, s.begin():
        existing = (await s.execute(select(Finding).where(Finding.case_id == case_id))).scalars().all()
        prev = {f.key_hash: {"status": f.status, "values": f.values} for f in existing}
        by_key = {f.key_hash: f for f in existing}
        m = merge(prev, drafts)
        for key, d, status in m.upserts:
            vals = [v.model_dump() for v in d.values]
            f = by_key.get(key)
            if f is None:
                s.add(Finding(org_id=org_id, case_id=case_id, key_hash=key, tier=d.tier.value,
                              severity=d.severity.value, rule_code=d.rule_code, field=d.field, title=d.title,
                              values=vals, suggested_fix=d.suggested_fix, status=status,
                              needs_human_review=d.needs_human_review, cannot_confirm=d.cannot_confirm,
                              citations=d.citations, rule_id=d.rule_id, first_seen_run=run_id, last_seen_run=run_id))
            else:
                f.values, f.title, f.status, f.last_seen_run = vals, d.title, status, run_id
                f.needs_human_review, f.citations, f.severity = d.needs_human_review, d.citations, d.severity.value
        for key in m.close_keys:
            by_key[key].status = "closed"
        await s.flush()
        all_f = (await s.execute(select(Finding).where(Finding.case_id == case_id))).scalars().all()
        fdicts = [_fdict(f) for f in all_f]
        await emit(s, org_id, case_id, "verdict", "checking", run_id=run_id)

    t2 = time.monotonic()
    vt = await write_verdict(provider, fdicts, recorder_for(org_id, case_id, run_id))
    await record_stage(org_id, case_id, run_id, "verdict_total", t2)
    cl = build_checklist(case_ctx, docs, fdicts, settings.low_confidence_threshold)

    async with system_session() as s, s.begin():
        v = Verdict(org_id=org_id, case_id=case_id, run_id=run_id, outcome=vt.outcome, text_ur=vt.text_ur,
                    text_en=vt.text_en, findings_hash=vt.findings_hash,
                    finding_ids=[f["id"] for f in fdicts if f["status"] in ("open", "reopened")],
                    value_diff_ok=vt.value_diff_ok, fallback_template_used=vt.fallback_template_used, model=vt.model)
        s.add(v)
        s.add(Checklist(org_id=org_id, case_id=case_id, run_id=run_id, payload=cl))
        await s.flush()
        await audit.append(s, org_id=org_id, case_id=case_id, action="verdict.created", target_type="verdict",
                           target_id=str(v.id), payload={"outcome": vt.outcome, "run_id": str(run_id),
                                                         "value_diff_ok": vt.value_diff_ok,
                                                         "fallback_template_used": vt.fallback_template_used,
                                                         "diff": m.diff})
        await s.execute(update(Run).where(Run.id == run_id).values(
            status="succeeded", finished_at=datetime.now(UTC), diff=m.diff))
        await s.execute(update(Case).where(Case.id == case_id).values(status=vt.outcome))
        await emit(s, org_id, case_id, "checklist", "done", run_id=run_id)
        await emit(s, org_id, case_id, "verdict", "done", vt.outcome, run_id=run_id)


def _fdict(f: Finding) -> dict[str, Any]:
    return {"id": str(f.id), "tier": f.tier, "severity": f.severity, "rule_code": f.rule_code, "field": f.field,
            "title": f.title, "values": f.values, "suggested_fix": f.suggested_fix, "status": f.status,
            "needs_human_review": f.needs_human_review, "cannot_confirm": f.cannot_confirm,
            "citations": f.citations}


HANDLERS = {"process_document": process_document, "analyze_case": analyze_case}
