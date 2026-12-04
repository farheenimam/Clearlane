"""Real-Gemini end-to-end run of ALL agents on the synthetic demo set (tests/fixtures/synthetic, labelled synthetic).

Runs: intake -> extraction -> cross-check -> compliance (+RAG) -> verdict (Urdu) -> supplier message (zh)
-> corrected packing list -> re-check -> checklist. Prints per-stage results; writes reports/real_e2e.json.
Usage: uv run python -m evals.real_e2e
"""
from __future__ import annotations

import asyncio
import json
import uuid
from pathlib import Path

from sqlalchemy import select

from app import storage
from app.agents.supplier import draft_message, supplier_fixable
from app.db import system_session
from app.llm.factory import get_provider
from app.models import Case, Document, Extraction, Finding, LLMCall, Membership, Org, User, Verdict
from app.pipeline import orchestrator

ROOT = Path(__file__).resolve().parents[2]
SET = ROOT / "tests" / "fixtures" / "synthetic" / "demo_kettles"


async def add_doc(org, user, case, path: Path, declared: str, version=1, supersedes=None):
    key = f"{org}/{case}/{uuid.uuid4()}"
    storage.put_bytes(key, path.read_bytes())
    async with system_session() as s, s.begin():
        d = Document(org_id=org, case_id=case, filename=path.name, declared_type=declared, storage_key=key,
                     mime="application/pdf", size_bytes=path.stat().st_size, uploaded_by=user, version=version,
                     supersedes_id=supersedes, status="received")
        s.add(d)
        await s.flush()
        return d.id


async def main() -> None:
    async with system_session() as s, s.begin():
        org, user = Org(name="E2E (synthetic)"), User(email=f"e2e{uuid.uuid4().hex[:6]}@example.com", password_hash="x")
        s.add_all([org, user])
        await s.flush()
        s.add(Membership(user_id=user.id, org_id=org.id, role="importer"))
        case = Case(org_id=org.id, title="Synthetic demo: kettles", importer_name="Indus Home Appliances (Pvt) Ltd",
                    importer_ntn="1234567-8", created_by=user.id)
        s.add(case)
        await s.flush()
        org_id, user_id, case_id = org.id, user.id, case.id
    ids = {}
    for t in ("commercial_invoice", "packing_list", "bill_of_lading"):
        ids[t] = await add_doc(org_id, user_id, case_id, SET / f"{t}.pdf", t)
    await asyncio.gather(*(orchestrator.process_document({"document_id": str(i)}) for i in ids.values()))
    await orchestrator.analyze_case({"case_id": str(case_id), "trigger": "upload"})
    out: dict = {"case_id": str(case_id)}
    async with system_session() as s:
        docs = (await s.execute(select(Document, Extraction).outerjoin(Extraction, Extraction.document_id == Document.id)
                                .where(Document.case_id == case_id))).all()
        out["documents"] = [{"type": d.doc_type, "status": d.status, "model": ex.model if ex else None,
                             "net_weight": ex.fields["net_weight"] if ex else None} for d, ex in docs]
        fs = (await s.execute(select(Finding).where(Finding.case_id == case_id))).scalars().all()
        out["findings_run1"] = sorted(f"{f.rule_code}:{f.status}" for f in fs)
        v = (await s.execute(select(Verdict).where(Verdict.case_id == case_id))).scalars().one()
        out["verdict"] = {"outcome": v.outcome, "llm_urdu": not v.fallback_template_used, "model": v.model,
                          "text_ur": v.text_ur}
        fdicts = [orchestrator._fdict(f) for f in fs]
    msg = await draft_message(get_provider(), "zh", "Indus Home Appliances (Pvt) Ltd", "Ningbo Bright Electric",
                              [f for f in fdicts if supplier_fixable(f)])
    out["supplier_zh"] = {"llm": not msg.fallback_template_used, "body": msg.body}
    async with system_session() as s, s.begin():
        (await s.get(Document, ids["packing_list"])).superseded = True
    new = await add_doc(org_id, user_id, case_id, SET / "packing_list_corrected.pdf", "packing_list", 2,
                        ids["packing_list"])
    await orchestrator.process_document({"document_id": str(new)})
    await orchestrator.analyze_case({"case_id": str(case_id), "trigger": "recheck"})
    async with system_session() as s:
        fs = (await s.execute(select(Finding).where(Finding.case_id == case_id))).scalars().all()
        out["findings_after_recheck"] = sorted(f"{f.rule_code}:{f.status}" for f in fs)
        calls = (await s.execute(select(LLMCall).where(LLMCall.case_id == case_id))).scalars().all()
        out["llm_calls"] = [f"{c.stage}:{c.model}:{c.status}:{c.latency_ms}ms" for c in calls if c.model]
        out["cost_usd"] = round(sum(c.cost_usd for c in calls), 5)
    (ROOT / "reports" / "real_e2e.json").write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({k: v for k, v in out.items() if k not in ("supplier_zh",)}, indent=1, ensure_ascii=False)[:4000])


if __name__ == "__main__":
    asyncio.run(main())
