"""End-to-end pipeline with a TEST-ONLY fake provider (no network). Covers upload -> verdict -> re-check."""
from __future__ import annotations

import io
import uuid

from PIL import Image
from sqlalchemy import select

from app import storage
from app.agents.schemas import Extraction, IntakeResult
from app.db import system_session
from app.llm.provider import LLMResult
from app.models import Case, Checklist, Document, Finding, Membership, Org, User, Verdict
from app.pipeline import orchestrator
from tests.helpers import BASE, IMPORTER, NTN, fields


class FakeProvider:
    name = "fake"
    available = True

    def __init__(self, by_type: dict[str, dict]):
        self.by_type = by_type
        self.queue: list[str] = []

    async def generate(self, *, stage, system, parts, schema=None, recorder=None):
        text = " ".join(getattr(p, "text", "") for p in parts)
        if schema is IntakeResult:
            t = self.queue.pop(0)
            data = IntakeResult(doc_type=t, language="en", legible=True, blur=0.0, skew_deg=0.0, confidence=0.99)
        elif schema is Extraction:
            t = text.split("Document type (from intake): ")[1].split(".")[0]
            data = Extraction.model_validate(self.by_type[t])
        else:
            from app.llm.provider import LLMError
            raise LLMError("not_configured", "fake provider writes no prose")  # -> deterministic templates
        return LLMResult(text="", data=data, model="fake", latency_ms=1, attempts=1)

    async def embed(self, texts, *, task_type="RETRIEVAL_DOCUMENT"):
        return [[0.0] * 1536 for _ in texts]


def _png() -> bytes:
    b = io.BytesIO()
    Image.new("RGB", (400, 300), "white").save(b, format="PNG")
    return b.getvalue()


async def _setup_case() -> tuple[uuid.UUID, uuid.UUID, uuid.UUID]:
    async with system_session() as s, s.begin():
        org = Org(name="Test Org")
        user = User(email=f"t{uuid.uuid4().hex[:8]}@example.com", password_hash="x")
        s.add_all([org, user])
        await s.flush()
        s.add(Membership(user_id=user.id, org_id=org.id, role="importer"))
        case = Case(org_id=org.id, title="Kettles", importer_name=IMPORTER, importer_ntn=NTN, created_by=user.id)
        s.add(case)
        await s.flush()
        return org.id, user.id, case.id


async def _add_doc(org, user, case, t, version=1, supersedes=None) -> uuid.UUID:
    key = f"{org}/{case}/{uuid.uuid4()}"
    storage.put_bytes(key, _png())
    async with system_session() as s, s.begin():
        d = Document(org_id=org, case_id=case, filename=f"{t}.png", declared_type=t, storage_key=key, mime="image/png",
                     size_bytes=100, uploaded_by=user, version=version, supersedes_id=supersedes, status="received")
        s.add(d)
        await s.flush()
        return d.id


async def test_full_pipeline_and_recheck(db_ready, monkeypatch):
    bad_pl = fields(**{**BASE, "net_weight": "4,060.00"})
    good = fields(**BASE)
    fp = FakeProvider({"commercial_invoice": good, "packing_list": bad_pl,
                       "bill_of_lading": fields(**{**BASE, "freight_terms": "FREIGHT COLLECT"})})
    monkeypatch.setattr(orchestrator, "get_provider", lambda: fp)
    org, user, case = await _setup_case()
    ids = {}
    for t in ("commercial_invoice", "packing_list", "bill_of_lading"):
        ids[t] = await _add_doc(org, user, case, t)
    for t in ("commercial_invoice", "packing_list", "bill_of_lading"):
        fp.queue.append(t)
        await orchestrator.process_document({"document_id": str(ids[t])})
    await orchestrator.analyze_case({"case_id": str(case), "trigger": "upload"})

    async with system_session() as s:
        fs = (await s.execute(select(Finding).where(Finding.case_id == case))).scalars().all()
        codes = {f.rule_code: f.status for f in fs}
        v = (await s.execute(select(Verdict).where(Verdict.case_id == case))).scalars().one()
        assert codes.get("XCHK.WEIGHT.NET") == "open"
        assert codes.get("PK.PSQCA.PERMIT_MISSING") == "open"
        assert v.outcome == "hold_risk" and v.value_diff_ok and "4,060.00" in v.text_ur
        assert (await s.execute(select(Checklist).where(Checklist.case_id == case))).scalars().first()

    # supplier sends corrected packing list -> re-check
    fp.by_type["packing_list"] = good
    async with system_session() as s, s.begin():
        old = await s.get(Document, ids["packing_list"])
        old.superseded = True
    new_id = await _add_doc(org, user, case, "packing_list", version=2, supersedes=ids["packing_list"])
    fp.queue.append("packing_list")
    await orchestrator.process_document({"document_id": str(new_id)})
    await orchestrator.analyze_case({"case_id": str(case), "trigger": "recheck"})
    async with system_session() as s:
        fs = (await s.execute(select(Finding).where(Finding.case_id == case))).scalars().all()
        st = {f.rule_code: f.status for f in fs}
        assert st["XCHK.WEIGHT.NET"] == "closed"
        assert st["PK.PSQCA.PERMIT_MISSING"] == "open"
