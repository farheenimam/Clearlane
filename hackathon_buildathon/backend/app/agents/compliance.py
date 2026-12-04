"""Compliance agent: goods -> HS code -> agency -> required permit (PDF sections 4 & 5).

Structured table first (rules), RAG second. Every flag cites a VERBATIM passage from a verified, current,
non-superseded official source; the quote is re-checked against stored chunk text (citation faithfulness).
If no verified rule applies or a citation cannot be verified, the output is "cannot confirm, needs human
review" — never an invented requirement.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.crosscheck import normalize as N
from app.agents.crosscheck.engine import DocInput
from app.agents.injection import UNTRUSTED_RULES, new_nonce, wrap_untrusted
from app.agents.schemas import FindingDraft, FindingValue, Severity, Tier
from app.ingest.load import norm_ws
from app.llm.provider import CallRecorder, LLMError, LLMProvider, TextPart
from app.models import Rule, Source, SourceChunk
from app.rag.retrieve import search

AGENCY_ALIASES = {
    "PSQCA": ["psqca", "pakistan standards", "quality control authority", "release order"],
    "PTA": ["pta", "telecommunication authority", "type approval", "certificate of compliance", "coc"],
    "DRAP": ["drap", "drug regulatory", "clearance certificate", "noc"],
    "FOOD": ["food authority", "pfa", "sfa", "bfa", "kpfsa"],
}


@dataclass
class GoodsProfile:
    descriptions: list[tuple[DocInput, str]] = field(default_factory=list)
    hs_codes: list[tuple[DocInput, str]] = field(default_factory=list)
    certificates: list[tuple[DocInput, dict[str, Any]]] = field(default_factory=list)


def profile(docs: list[DocInput]) -> GoodsProfile:
    p = GoodsProfile()
    for d in docs:
        desc = d.val("goods_description")
        if desc:
            p.descriptions.append((d, desc))
        for it in d.fields.get("line_items") or []:
            if it.get("description"):
                p.descriptions.append((d, str(it["description"])))
            hc = N.hs_code(it.get("hs_code"))
            if hc:
                p.hs_codes.append((d, hc))
        for h in d.list_vals("hs_codes"):
            hc = N.hs_code(h)
            if hc:
                p.hs_codes.append((d, hc))
        for c in d.fields.get("certificates") or []:
            p.certificates.append((d, c))
        if d.doc_type == "certificate":
            p.certificates.append((d, {
                "issuer": d.val("shipper_name"), "number": d.val("document_number"),
                "holder": d.val("consignee_name"), "product": d.val("goods_description"),
            }))
    return p


def hs_match(hc: str, prefix: str) -> bool:
    """Same tariff line when the codes agree on their common length, which must be >= 6 digits."""
    n = min(len(hc), len(prefix))
    return n >= 6 and hc[:n] == prefix[:n]


def _term_hit(term: str, text: str) -> bool:
    t = term.lower()
    if re.search(r"[一-鿿]", t):
        return t in text
    return re.search(rf"(?<![a-z]){re.escape(t)}(?![a-z])", text) is not None


def match_rules(rules: list[Rule], prof: GoodsProfile) -> list[tuple[Rule, str, DocInput | None, str | None]]:
    """Return (rule, basis, doc, evidence) for each matching verified rule. basis: hs_code | description."""
    out: list[tuple[Rule, str, DocInput | None, str | None]] = []
    for r in rules:
        hit = None
        for d, hc in prof.hs_codes:
            if any(hs_match(hc, pref) for pref in r.hs_prefixes):
                hit = (r, "hs_code", d, hc)
                break
        if hit is None:
            for d, desc in prof.descriptions:
                low = desc.lower()
                if any(_term_hit(t, low) for t in r.match_terms):
                    hit = (r, "description", d, desc)
                    break
        if hit:
            out.append(hit)
    return out


async def verify_citations(session: AsyncSession, rule: Rule, today: date) -> tuple[list[dict[str, Any]], list[str]]:
    """Citation-faithfulness check: each quote must occur in stored chunk text of a citable source."""
    good, problems = [], []
    for c in rule.citations:
        src = await session.get(Source, c["source_id"])
        if src is None:
            problems.append(f"source {c['source_id']} missing")
            continue
        if src.status != "verified" or src.superseded_by or (src.effective_date and src.effective_date > today):
            problems.append(f"source {src.id} is not current/verified")
            continue
        chunks = (await session.execute(
            select(SourceChunk.text, SourceChunk.page).where(SourceChunk.source_id == src.id)
        )).all()
        q = norm_ws(c["quote"])
        joined = norm_ws(" ".join(t for t, _ in chunks))
        if q not in joined:
            problems.append(f"quote not found in {src.id}")
            continue
        page = next((p for t, p in chunks if q in norm_ws(t)), c.get("page"))
        good.append({
            "source_id": src.id, "title": src.title, "number": src.number, "url": src.url,
            "locator": f"page {page}" if page else None, "quote": c["quote"],
            "effective_date": src.effective_date.isoformat() if src.effective_date else None,
            "fetched_at": src.fetched_at.isoformat(), "sha256": src.sha256, "status": src.status,
        })
    return good, problems


def _cert_for(agency: str, prof: GoodsProfile) -> tuple[DocInput, dict[str, Any]] | None:
    aliases = AGENCY_ALIASES.get(agency, [agency.lower()])
    for d, c in prof.certificates:
        blob = " ".join(str(c.get(k) or "") for k in ("issuer", "number", "product")).lower()
        if any(a in blob for a in aliases) and c.get("number"):
            return d, c
    return None


class RulePick(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rule_id: str | None = Field(description="id of the candidate rule that covers these goods, or null")
    confidence: float = Field(ge=0, le=1)
    reason: str


PICK_SYSTEM = (
    "You map a goods description from an import document to at most one candidate regulatory rule. Choose a "
    "rule only if the goods are clearly the product the rule names; otherwise return rule_id=null. Never invent "
    "rules or ids. Be conservative: confidence < 0.7 when unsure. " + UNTRUSTED_RULES
)


async def llm_pick(provider: LLMProvider, desc: str, candidates: list[Rule],
                   recorder: CallRecorder | None) -> RulePick | None:
    if not provider.available or not candidates:
        return None
    nonce = new_nonce()
    cand = "\n".join(f"- id={r.id}: {r.product_label} (agency {r.agency})" for r in candidates)
    try:
        res = await provider.generate(
            stage="compliance", system=PICK_SYSTEM, schema=RulePick, recorder=recorder,
            parts=[TextPart(f"Candidate rules:\n{cand}\n\nGoods description:\n"
                            + wrap_untrusted("goods_description", desc[:1500], nonce))],
        )
    except LLMError:
        return None
    pick: RulePick = res.data
    if pick.rule_id is not None and pick.rule_id not in {r.id for r in candidates}:
        return None  # hallucinated id -> ignored
    return pick


async def run_compliance(session: AsyncSession, docs: list[DocInput], importer_name: str,
                         provider: LLMProvider | None = None, recorder: CallRecorder | None = None,
                         today: date | None = None) -> list[FindingDraft]:
    today = today or date.today()
    rules = list((await session.execute(select(Rule).where(Rule.status == "verified"))).scalars())
    prof = profile(docs)
    out: list[FindingDraft] = []
    matches = match_rules(rules, prof)
    llm_suggested: set[str] = set()

    if not matches and prof.descriptions and provider is not None:
        desc = "; ".join(d for _, d in prof.descriptions)[:1500]
        hits = await search(session, desc, k=6, provider=provider, today=today)
        hit_sources = {h.source_id for h in hits}
        candidates = [r for r in rules if any(c["source_id"] in hit_sources for c in r.citations)] or rules
        pick = await llm_pick(provider, desc, candidates, recorder)
        if pick and pick.rule_id and pick.confidence >= 0.7:
            r = next(x for x in rules if x.id == pick.rule_id)
            matches = [(r, "llm_suggested", prof.descriptions[0][0], prof.descriptions[0][1])]
            llm_suggested.add(r.id)

    for rule, basis, doc, evidence in matches:
        cits, problems = await verify_citations(session, rule, today)
        code_base = f"PK.{rule.agency}"
        desc_val = FindingValue(document_id=doc.document_id if doc else None, doc_type=doc.doc_type if doc else "case",
                                value=evidence)
        if problems or not cits:
            out.append(FindingDraft(
                tier=Tier.pk_specific, severity=Severity.medium, rule_code=f"{code_base}.CANNOT_CONFIRM",
                field="permit", title=f"Cannot confirm {rule.agency} requirement — needs human review",
                values=[desc_val], suggested_fix="Ask the clearing agent to confirm the permit requirement.",
                needs_human_review=True, cannot_confirm=True, rule_id=rule.id,
            ))
            continue
        review = basis != "hs_code"
        cert = _cert_for(rule.agency, prof)
        if cert is None:
            out.append(FindingDraft(
                tier=Tier.pk_specific, severity=Severity.high, rule_code=f"{code_base}.PERMIT_MISSING",
                field="permit",
                title=f"{rule.product_label}: {rule.required_document} not found in the documents",
                values=[desc_val, FindingValue(document_id=None, doc_type="required", value=rule.required_document)],
                suggested_fix=f"{rule.requirement} Obtain it before filing the GD and add its number to the "
                f"documents for the clearing agent.",
                needs_human_review=review, citations=cits, rule_id=rule.id,
            ))
        else:
            cdoc, c = cert
            holder = c.get("holder")
            if holder and not N.names_match(holder, importer_name):
                out.append(FindingDraft(
                    tier=Tier.pk_specific, severity=Severity.high, rule_code=f"{code_base}.PERMIT_HOLDER",
                    field="permit.holder", title=f"{rule.agency} certificate holder does not match the importer",
                    values=[FindingValue(document_id=None, doc_type="case", value=importer_name),
                            FindingValue(document_id=cdoc.document_id, doc_type=cdoc.doc_type, value=holder)],
                    suggested_fix="The permit must be issued to the importer of record; check with the issuer.",
                    needs_human_review=review, citations=cits, rule_id=rule.id,
                ))
            product = c.get("product")
            goods_tokens = frozenset().union(*(N.name_tokens(d) for _, d in prof.descriptions))                 if prof.descriptions else frozenset()
            if product and goods_tokens and not (N.name_tokens(product) & goods_tokens):
                out.append(FindingDraft(
                    tier=Tier.pk_specific, severity=Severity.medium, rule_code=f"{code_base}.PERMIT_PRODUCT",
                    field="permit.product", title=f"{rule.agency} certificate product does not match the goods",
                    values=[desc_val, FindingValue(document_id=cdoc.document_id, doc_type=cdoc.doc_type,
                                                   value=product)],
                    suggested_fix="Check that the certificate covers this exact product/model.",
                    needs_human_review=True, citations=cits, rule_id=rule.id,
                ))
        if basis != "hs_code" and rule.hs_prefixes and prof.hs_codes:
            in_scope = any(hs_match(hc, p) for _, hc in prof.hs_codes for p in rule.hs_prefixes)
            if not in_scope:
                d0, hc0 = prof.hs_codes[0]
                out.append(FindingDraft(
                    tier=Tier.pk_specific, severity=Severity.medium, rule_code=f"{code_base}.HS_SCOPE",
                    field="hs_codes",
                    title=f"Goods look like '{rule.product_label}' but the HS code is outside the listed PCT codes",
                    values=[FindingValue(document_id=d0.document_id, doc_type=d0.doc_type, value=hc0),
                            FindingValue(document_id=None, doc_type="rule", value=", ".join(rule.hs_prefixes))],
                    suggested_fix="Confirm the HS classification with the clearing agent before filing.",
                    needs_human_review=True, citations=cits, rule_id=rule.id,
                ))

    if not matches and docs:
        base = next((d for d in docs if d.doc_type == "commercial_invoice"), docs[0])
        out.append(FindingDraft(
            tier=Tier.pk_specific, severity=Severity.low, rule_code="PK.CANNOT_CONFIRM", field="permit",
            title="Cannot confirm permit requirements — product not in the verified rules table",
            values=[FindingValue(document_id=base.document_id, doc_type=base.doc_type,
                                 value=base.val("goods_description"))],
            suggested_fix="Ask the clearing agent to check PSQCA/PTA/DRAP/Food Authority requirements for this "
            "product. The tool only covers a small verified set of products.",
            needs_human_review=True, cannot_confirm=True,
        ))
    for f in out:
        if f.rule_id in llm_suggested:
            f.needs_human_review = True
    return out
