"""Compliance agent against the real, loaded rules table (official sources fetched by app.ingest.fetch)."""
from __future__ import annotations

from datetime import date

from app.agents.compliance import run_compliance
from app.db import system_session
from tests.helpers import BASE, IMPORTER, doc

TODAY = date(2026, 11, 24)


def _docs(**over):
    return [doc("commercial_invoice", **{**BASE, **over}), doc("packing_list", **{**BASE, **over}),
            doc("bill_of_lading", **{**BASE, **over})]


async def test_kettle_without_psqca_release_order_is_flagged_with_citation(db_ready):
    async with system_session() as s:
        out = await run_compliance(s, _docs(), IMPORTER, provider=None, today=TODAY)
    f = next(f for f in out if f.rule_code == "PK.PSQCA.PERMIT_MISSING")
    assert f.tier == "pk_specific" and not f.cannot_confirm and not f.needs_human_review  # matched by HS code
    quotes = [c["quote"] for c in f.citations]
    assert "8516.7100 Electric kettles and jugs for household and similar purposes 253" in quotes
    c0 = f.citations[0]
    assert c0["url"].startswith("https://www.psw.gov.pk/") and c0["sha256"] and c0["effective_date"] == "2024-01-03"


async def test_certificate_present_matching_holder_clears_permit(db_ready):
    cert = [{"issuer": "PSQCA", "number": "RO-2026-000123", "holder": IMPORTER, "product": "Electric kettle",
             "valid_until": None, "confidence": 0.95}]
    async with system_session() as s:
        out = await run_compliance(s, _docs(certificates=cert), IMPORTER, provider=None, today=TODAY)
    assert not any(f.rule_code.startswith("PK.PSQCA.PERMIT") for f in out)


async def test_certificate_for_other_holder_is_flagged(db_ready):
    cert = [{"issuer": "PSQCA", "number": "RO-2026-000123", "holder": "Karachi Traders", "product": "Electric kettle",
             "valid_until": None, "confidence": 0.95}]
    async with system_session() as s:
        out = await run_compliance(s, _docs(certificates=cert), IMPORTER, provider=None, today=TODAY)
    assert any(f.rule_code == "PK.PSQCA.PERMIT_HOLDER" for f in out)


async def test_description_match_with_wrong_hs_code(db_ready):
    async with system_session() as s:
        out = await run_compliance(s, _docs(hs_codes=["8509.4000"]), IMPORTER, provider=None, today=TODAY)
    c = {f.rule_code for f in out}
    assert "PK.PSQCA.HS_SCOPE" in c and "PK.PSQCA.PERMIT_MISSING" in c
    assert all(f.needs_human_review for f in out if f.rule_code.startswith("PK.PSQCA"))


async def test_mobile_phones_need_pta(db_ready):
    async with system_session() as s:
        out = await run_compliance(s, _docs(goods_description="Smartphone 128GB, model X5", hs_codes=["8517.1300"]),
                                   IMPORTER, provider=None, today=TODAY)
    f = next(f for f in out if f.rule_code == "PK.PTA.PERMIT_MISSING")
    assert f.needs_human_review  # description-based: PTA source states no HS code
    assert any("Type Approval certificate from PTA" in c["quote"] for c in f.citations)


async def test_unknown_product_cannot_confirm(db_ready):
    async with system_session() as s:
        out = await run_compliance(s, _docs(goods_description="Cotton bath towels 70x140cm", hs_codes=["6302.6000"]),
                                   IMPORTER, provider=None, today=TODAY)
    assert [f.rule_code for f in out] == ["PK.CANNOT_CONFIRM"]
    assert out[0].cannot_confirm and out[0].needs_human_review and not out[0].citations


async def test_superseded_source_never_cited(db_ready):
    async with system_session() as s:
        out = await run_compliance(s, _docs(), IMPORTER, provider=None, today=TODAY)
    for f in out:
        assert all(c["source_id"] != "psw-psqca-circular-annex-a-2023" for c in f.citations)
