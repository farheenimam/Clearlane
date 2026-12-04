"""Deterministic cross-check engine (PDF section 4: blockers, warnings).

Input: extractions per document (Extraction-shaped dicts) + case context.
Output: FindingDraft list. No LLM, no I/O, fully unit-testable.
Pakistan-specific checks live in app.agents.compliance (they need the rules table).
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Any

from app.agents.crosscheck import normalize as N
from app.agents.schemas import KEY_FIELDS, FindingDraft, FindingValue, Severity, Tier

DOC_LABEL = {
    "commercial_invoice": "invoice",
    "packing_list": "packing list",
    "bill_of_lading": "bill of lading",
    "certificate": "certificate",
}

VAGUE_TERMS = {
    "goods", "general goods", "general merchandise", "merchandise", "parts", "spare parts", "accessories",
    "samples", "sample", "items", "products", "materials", "as per invoice", "as per proforma", "misc",
    "miscellaneous", "various", "assorted", "stc", "said to contain", "cargo", "consumer goods", "machinery",
    "equipment", "electronics", "chemicals", "货物", "配件", "样品",
}


@dataclass
class DocInput:
    document_id: str
    doc_type: str
    fields: dict[str, Any]  # Extraction.model_dump()

    def f(self, name: str) -> dict[str, Any] | None:
        v = self.fields.get(name)
        return v if isinstance(v, dict) else None

    def val(self, name: str) -> str | None:
        fld = self.f(name)
        if not fld:
            return None
        v = fld.get("value")
        if v is None and "values" in fld:
            return ", ".join(fld["values"]) or None
        return v if v not in ("", "N/A", "n/a", "-") else None

    def conf(self, name: str) -> float:
        fld = self.f(name)
        return float(fld.get("confidence", 0.0)) if fld else 0.0

    def list_vals(self, name: str) -> list[str]:
        fld = self.f(name)
        if not fld:
            return []
        return [str(x) for x in fld.get("values", [])]

    @property
    def label(self) -> str:
        return DOC_LABEL.get(self.doc_type, self.doc_type)


@dataclass
class CaseContext:
    importer_name: str
    importer_ntn: str
    today: date = field(default_factory=date.today)
    low_conf: float = 0.80
    tol: N.Tolerance = field(default_factory=N.Tolerance)


def _fv(d: DocInput, value: str | None, unit: str | None = None, conf_field: str | None = None) -> FindingValue:
    return FindingValue(
        document_id=d.document_id, doc_type=d.doc_type, value=value, unit=unit,
        confidence=d.conf(conf_field) if conf_field else None,
    )


class Engine:
    def __init__(self, docs: list[DocInput], ctx: CaseContext) -> None:
        self.docs = docs
        self.ctx = ctx
        self.by_type: dict[str, DocInput] = {}
        for d in docs:
            self.by_type.setdefault(d.doc_type, d)
        self.out: list[FindingDraft] = []

    # ------------------------------------------------------------------ helpers
    def inv(self) -> DocInput | None:
        return self.by_type.get("commercial_invoice")

    def pl(self) -> DocInput | None:
        return self.by_type.get("packing_list")

    def bl(self) -> DocInput | None:
        return self.by_type.get("bill_of_lading")

    def present(self, *types: str) -> list[DocInput]:
        return [self.by_type[t] for t in types if t in self.by_type]

    def add(self, **kw: Any) -> None:
        values: list[FindingValue] = kw["values"]
        involved_fields = kw.pop("conf_fields", [])
        low = [
            v for v in values
            if v.confidence is not None and v.confidence < self.ctx.low_conf
        ]
        if low or any(
            d.conf(f) < self.ctx.low_conf for d in self.docs for f in involved_fields if d.f(f) is not None
            and any(v.document_id == d.document_id for v in values)
        ):
            kw["needs_human_review"] = True
        self.out.append(FindingDraft(**kw))

    def _pairwise(self, docs: list[DocInput]) -> list[tuple[DocInput, DocInput]]:
        return [(a, b) for i, a in enumerate(docs) for b in docs[i + 1:]]

    # ------------------------------------------------------------------ run
    def run(self) -> list[FindingDraft]:
        self.check_consignee()
        self.check_quantity()
        self.check_weights()
        self.check_packages()
        self.check_value_currency()
        self.check_ports()
        self.check_incoterms()
        self.check_containers_seals()
        self.check_container_wise_packing_list()
        # warnings
        self.check_description()
        self.check_hs_codes()
        self.check_dates()
        self.check_incoterm_freight()
        self.check_low_confidence_unused()
        self.check_missing_documents()
        return self.out

    # ------------------------------------------------------------------ blockers
    def check_consignee(self) -> None:
        for d in self.present("commercial_invoice", "bill_of_lading", "packing_list"):
            name = d.val("consignee_name")
            if name and not N.names_match(name, self.ctx.importer_name):
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.CONSIGNEE.NAME",
                    field="consignee_name", title=f"Consignee on {d.label} does not match importer",
                    values=[
                        FindingValue(document_id=None, doc_type="case", value=self.ctx.importer_name),
                        _fv(d, name, conf_field="consignee_name"),
                    ],
                    suggested_fix=f"Ask the supplier to reissue the {d.label} with consignee "
                    f"'{self.ctx.importer_name}' exactly as registered.",
                    conf_fields=["consignee_name"],
                )
        want = N.ntn(self.ctx.importer_ntn)
        seen_any = False
        for d in self.present("commercial_invoice", "bill_of_lading"):
            raw = d.val("consignee_ntn")
            if raw is None:
                continue
            seen_any = True
            if N.ntn(raw) != want:
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.CONSIGNEE.NTN",
                    field="consignee_ntn", title=f"NTN on {d.label} does not match importer NTN",
                    values=[
                        FindingValue(document_id=None, doc_type="case", value=self.ctx.importer_ntn),
                        _fv(d, raw, conf_field="consignee_ntn"),
                    ],
                    suggested_fix=f"Correct the consignee NTN on the {d.label} to {self.ctx.importer_ntn}.",
                    conf_fields=["consignee_ntn"],
                )
        if not seen_any and self.present("commercial_invoice", "bill_of_lading"):
            d = self.inv() or self.bl()
            assert d is not None
            self.add(
                tier=Tier.warning, severity=Severity.medium, rule_code="XCHK.CONSIGNEE.NTN_MISSING",
                field="consignee_ntn", title="Importer NTN not shown on invoice or bill of lading",
                values=[
                    FindingValue(document_id=None, doc_type="case", value=self.ctx.importer_ntn),
                    _fv(d, None),
                ],
                suggested_fix=f"Ask the supplier to print the consignee NTN {self.ctx.importer_ntn} on the documents.",
            )

    def check_quantity(self) -> None:
        docs = [d for d in self.present("commercial_invoice", "packing_list") if d.val("total_quantity")]
        for a, b in self._pairwise(docs):
            qa, qb = N.parse_number(a.val("total_quantity")), N.parse_number(b.val("total_quantity"))
            ua, ub = N.count_unit(a.val("quantity_unit")), N.count_unit(b.val("quantity_unit"))
            if qa is None or qb is None:
                continue
            unit_conflict = bool(ua and ub and ua != ub)
            if qa != qb or unit_conflict:
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.QTY.TOTAL",
                    field="total_quantity",
                    title="Total quantity or unit differs between invoice and packing list",
                    values=[
                        _fv(a, a.val("total_quantity"), a.val("quantity_unit"), "total_quantity"),
                        _fv(b, b.val("total_quantity"), b.val("quantity_unit"), "total_quantity"),
                    ],
                    suggested_fix="Confirm the shipped quantity and unit with the supplier and reissue the "
                    "incorrect document so both match.",
                    conf_fields=["total_quantity", "quantity_unit"],
                )
        # line-item arithmetic on the invoice
        inv = self.inv()
        if inv:
            items = inv.fields.get("line_items") or []
            q_sum = Decimal(0)
            ok = bool(items)
            for it in items:
                q = N.parse_number(it.get("quantity"))
                if q is None:
                    ok = False
                    break
                q_sum += q
            total = N.parse_number(inv.val("total_quantity"))
            if ok and total is not None and q_sum != total:
                self.add(
                    tier=Tier.blocker, severity=Severity.medium, rule_code="XCHK.QTY.LINE_SUM",
                    field="total_quantity", title="Invoice line quantities do not add up to the invoice total",
                    values=[
                        _fv(inv, N.fmt_decimal(q_sum), inv.val("quantity_unit")),
                        _fv(inv, inv.val("total_quantity"), inv.val("quantity_unit"), "total_quantity"),
                    ],
                    suggested_fix="Ask the supplier to correct the invoice totals.",
                )

    def _weight_check(self, fld: str, unit_fld: str, code: str, label: str, types: tuple[str, ...]) -> None:
        docs = [d for d in self.present(*types) if d.val(fld)]
        for a, b in self._pairwise(docs):
            ka = N.weight_to_kg(a.val(fld), a.val(unit_fld))
            kb = N.weight_to_kg(b.val(fld), b.val(unit_fld))
            if ka is None or kb is None:
                continue
            if not self.ctx.tol.weight_equal(ka, kb):
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code=code, field=fld,
                    title=f"{label} differs between {a.label} and {b.label}",
                    values=[
                        _fv(a, a.val(fld), a.val(unit_fld) or "KG", fld),
                        _fv(b, b.val(fld), b.val(unit_fld) or "KG", fld),
                    ],
                    suggested_fix=f"Confirm the correct {label.lower()} (weighbridge/packing data) and reissue "
                    f"the document that is wrong.",
                    conf_fields=[fld, unit_fld],
                )

    def check_weights(self) -> None:
        all3 = ("commercial_invoice", "packing_list", "bill_of_lading")
        self._weight_check("gross_weight", "gross_weight_unit", "XCHK.WEIGHT.GROSS", "Gross weight", all3)
        self._weight_check("net_weight", "net_weight_unit", "XCHK.WEIGHT.NET", "Net weight", all3)
        for d in self.docs:
            g = N.weight_to_kg(d.val("gross_weight"), d.val("gross_weight_unit"))
            n = N.weight_to_kg(d.val("net_weight"), d.val("net_weight_unit"))
            if g is not None and n is not None and n > g:
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.WEIGHT.NET_GT_GROSS",
                    field="net_weight", title=f"Net weight is greater than gross weight on {d.label}",
                    values=[
                        _fv(d, d.val("net_weight"), d.val("net_weight_unit") or "KG", "net_weight"),
                        _fv(d, d.val("gross_weight"), d.val("gross_weight_unit") or "KG", "gross_weight"),
                    ],
                    suggested_fix=f"Ask the supplier to correct the weights on the {d.label}.",
                    conf_fields=["net_weight", "gross_weight"],
                )

    def check_packages(self) -> None:
        docs = [d for d in self.present("commercial_invoice", "packing_list", "bill_of_lading")
                if d.val("package_count")]
        for a, b in self._pairwise(docs):
            na, nb = N.parse_number(a.val("package_count")), N.parse_number(b.val("package_count"))
            if na is None or nb is None:
                continue
            ua, ub = N.count_unit(a.val("package_unit")), N.count_unit(b.val("package_unit"))
            if na != nb or (ua and ub and ua != ub):
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.PACKAGES.COUNT",
                    field="package_count", title=f"Package count differs between {a.label} and {b.label}",
                    values=[
                        _fv(a, a.val("package_count"), a.val("package_unit"), "package_count"),
                        _fv(b, b.val("package_count"), b.val("package_unit"), "package_count"),
                    ],
                    suggested_fix="Confirm the number of packages loaded and reissue the incorrect document.",
                    conf_fields=["package_count", "package_unit"],
                )

    def check_value_currency(self) -> None:
        inv = self.inv()
        docs = [d for d in self.docs if d.val("currency")]
        for a, b in self._pairwise(docs):
            ca, cb = N.currency(a.val("currency")), N.currency(b.val("currency"))
            if ca and cb and ca != cb:
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.VALUE.CURRENCY",
                    field="currency", title=f"Currency differs between {a.label} and {b.label}",
                    values=[_fv(a, a.val("currency"), None, "currency"), _fv(b, b.val("currency"), None, "currency")],
                    suggested_fix="All documents must state the same invoice currency; ask the supplier to correct it.",
                    conf_fields=["currency"],
                )
        docs_v = [d for d in self.docs if d.val("total_value")]
        for a, b in self._pairwise(docs_v):
            va, vb = N.parse_number(a.val("total_value")), N.parse_number(b.val("total_value"))
            if va is not None and vb is not None and abs(va - vb) > self.ctx.tol.value_abs:
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.VALUE.TOTAL",
                    field="total_value", title=f"Declared value differs between {a.label} and {b.label}",
                    values=[
                        _fv(a, a.val("total_value"), a.val("currency"), "total_value"),
                        _fv(b, b.val("total_value"), b.val("currency"), "total_value"),
                    ],
                    suggested_fix="The invoice value must be the same on every document; ask the supplier to "
                    "correct the wrong one.",
                    conf_fields=["total_value"],
                )
        if inv:
            if not inv.val("total_value"):
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.VALUE.MISSING",
                    field="total_value", title="Invoice total value is missing",
                    values=[_fv(inv, None)], suggested_fix="Ask the supplier for an invoice that states the total value.",
                )
            if not inv.val("currency"):
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.VALUE.CURRENCY_MISSING",
                    field="currency", title="Invoice currency is missing",
                    values=[_fv(inv, None)], suggested_fix="Ask the supplier to state the invoice currency.",
                )
            items = inv.fields.get("line_items") or []
            amounts = [N.parse_number(it.get("amount")) for it in items]
            total = N.parse_number(inv.val("total_value"))
            if items and all(a is not None for a in amounts) and total is not None:
                s = sum((a for a in amounts if a is not None), Decimal(0))
                if abs(s - total) > self.ctx.tol.value_abs:
                    self.add(
                        tier=Tier.blocker, severity=Severity.medium, rule_code="XCHK.VALUE.LINE_SUM",
                        field="total_value", title="Invoice line amounts do not add up to the invoice total",
                        values=[
                            _fv(inv, N.fmt_decimal(s), inv.val("currency")),
                            _fv(inv, inv.val("total_value"), inv.val("currency"), "total_value"),
                        ],
                        suggested_fix="Ask the supplier to correct the invoice arithmetic.",
                    )
            for it in items:
                q, p, a = (N.parse_number(it.get(k)) for k in ("quantity", "unit_price", "amount"))
                if q is not None and p is not None and a is not None and abs(q * p - a) > Decimal("0.05"):
                    self.add(
                        tier=Tier.blocker, severity=Severity.medium, rule_code="XCHK.VALUE.LINE_MATH",
                        field="line_items.amount",
                        title=f"Line '{(it.get('description') or '')[:40]}': quantity × price ≠ amount",
                        values=[
                            _fv(inv, N.fmt_decimal(q * p), inv.val("currency")),
                            _fv(inv, it.get("amount"), inv.val("currency")),
                        ],
                        suggested_fix="Ask the supplier to correct the line amount.",
                    )

    def _simple_compare(self, fld: str, code: str, label: str, norm: Any, types: tuple[str, ...]) -> None:
        docs = [d for d in self.present(*types) if d.val(fld)]
        for a, b in self._pairwise(docs):
            na, nb = norm(a.val(fld)), norm(b.val(fld))
            if na and nb and na != nb:
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code=code, field=fld,
                    title=f"{label} differs between {a.label} and {b.label}",
                    values=[_fv(a, a.val(fld), None, fld), _fv(b, b.val(fld), None, fld)],
                    suggested_fix=f"Make the {label.lower()} identical on all documents (the bill of lading "
                    f"reflects the actual shipment).",
                    conf_fields=[fld],
                )

    def check_ports(self) -> None:
        all3 = ("commercial_invoice", "packing_list", "bill_of_lading")
        self._simple_compare("port_of_loading", "XCHK.PORT.LOADING", "Port of loading", N.port, all3)
        self._simple_compare("port_of_discharge", "XCHK.PORT.DISCHARGE", "Port of discharge", N.port, all3)

    def check_incoterms(self) -> None:
        self._simple_compare(
            "incoterm", "XCHK.INCOTERM", "Incoterm", N.incoterm,
            ("commercial_invoice", "packing_list", "bill_of_lading"),
        )

    def check_containers_seals(self) -> None:
        for d in self.docs:
            for cn in N.container_numbers(d.list_vals("container_numbers")):
                if not N.container_check_digit_ok(cn):
                    self.add(
                        tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.CONTAINER.CHECKDIGIT",
                        field="container_numbers",
                        title=f"Container number {cn} on {d.label} fails the ISO 6346 check digit",
                        values=[_fv(d, cn, None, "container_numbers")],
                        suggested_fix="Verify the container number against the shipping line record; it is "
                        "probably mistyped.",
                        conf_fields=["container_numbers"],
                    )
        for fld, code, label, norm in (
            ("container_numbers", "XCHK.CONTAINER.NUMBERS", "Container numbers", N.container_numbers),
            ("seal_numbers", "XCHK.SEAL.NUMBERS", "Seal numbers", N.seal_numbers),
        ):
            docs = [d for d in self.present("packing_list", "bill_of_lading", "commercial_invoice")
                    if d.list_vals(fld)]
            for a, b in self._pairwise(docs):
                sa, sb = set(norm(a.list_vals(fld))), set(norm(b.list_vals(fld)))
                if sa and sb and sa != sb:
                    self.add(
                        tier=Tier.blocker, severity=Severity.high, rule_code=code, field=fld,
                        title=f"{label} differ between {a.label} and {b.label}",
                        values=[
                            _fv(a, ", ".join(sorted(sa)), None, fld),
                            _fv(b, ", ".join(sorted(sb)), None, fld),
                        ],
                        suggested_fix=f"{label} must match the bill of lading exactly; ask the supplier to correct "
                        f"the {a.label if b.doc_type == 'bill_of_lading' else b.label}.",
                        conf_fields=[fld],
                    )

    def check_container_wise_packing_list(self) -> None:
        """Customs requires container-wise packing lists that match the invoice (PDF 'why now')."""
        pl, bl = self.pl(), self.bl()
        if not pl or not bl:
            return
        containers = N.container_numbers(bl.list_vals("container_numbers"))
        if len(containers) < 2:
            return
        items = pl.fields.get("line_items") or []
        covered = {cn for it in items for cn in N.container_numbers(it.get("container_number"))}
        missing = [c for c in containers if c not in covered]
        if missing:
            self.add(
                tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.PACKINGLIST.CONTAINER_WISE",
                field="line_items.container_number",
                title="Packing list is not container-wise for a multi-container shipment",
                values=[
                    _fv(bl, ", ".join(containers), None, "container_numbers"),
                    _fv(pl, ", ".join(sorted(covered)) or None),
                ],
                suggested_fix="Ask the supplier for a container-wise packing list: goods, packages and weights "
                "per container number, matching the invoice.",
            )

    # ------------------------------------------------------------------ warnings
    def check_description(self) -> None:
        for d in self.present("commercial_invoice", "packing_list", "bill_of_lading"):
            desc = d.val("goods_description")
            if desc is None:
                if d.doc_type == "commercial_invoice":
                    self.add(
                        tier=Tier.warning, severity=Severity.medium, rule_code="XCHK.DESC.MISSING",
                        field="goods_description", title="Invoice has no goods description",
                        values=[_fv(d, None)], suggested_fix="Ask for a full commercial description of the goods.",
                    )
                continue
            clean = re.sub(r"[^a-z一-鿿 ]", " ", desc.lower()).strip()
            clean = re.sub(r"\s+", " ", clean)
            words = [w for w in clean.split() if len(w) > 1]
            if clean in VAGUE_TERMS or len(words) < 2 or (len(words) <= 3 and any(w in VAGUE_TERMS for w in words)):
                self.add(
                    tier=Tier.warning, severity=Severity.medium, rule_code="XCHK.DESC.VAGUE",
                    field="goods_description", title=f"Goods description on {d.label} is too vague",
                    values=[_fv(d, desc, None, "goods_description")],
                    suggested_fix="Ask for a specific description (product type, model, material, use) so the HS "
                    "code and permits can be checked.",
                )

    def check_hs_codes(self) -> None:
        inv, pl = self.inv(), self.pl()
        base = inv or pl
        if base is None:
            return
        codes: dict[str, set[str]] = {}
        for d in self.present("commercial_invoice", "packing_list", "bill_of_lading"):
            cs = {c for c in (N.hs_code(x) for x in d.list_vals("hs_codes")) if c}
            cs |= {c for c in (N.hs_code(it.get("hs_code")) for it in d.fields.get("line_items") or []) if c}
            if cs:
                codes[d.doc_type] = cs
        if not any(t in codes for t in ("commercial_invoice", "packing_list")):
            self.add(
                tier=Tier.warning, severity=Severity.medium, rule_code="XCHK.HS.MISSING", field="hs_codes",
                title="No HS code on invoice or packing list",
                values=[_fv(base, None)],
                suggested_fix="Ask the supplier to print the HS code for each line; the clearing agent needs it for "
                "the GD and permit checks.",
            )
            if not codes:
                return
        docs = [self.by_type[t] for t in codes]
        for a, b in self._pairwise(docs):
            sa = {c[:6] for c in codes[a.doc_type]}
            sb = {c[:6] for c in codes[b.doc_type]}
            if sa != sb:
                self.add(
                    tier=Tier.warning, severity=Severity.medium, rule_code="XCHK.HS.MISMATCH", field="hs_codes",
                    title=f"HS codes differ between {a.label} and {b.label}",
                    values=[
                        _fv(a, ", ".join(sorted(codes[a.doc_type])), None, "hs_codes"),
                        _fv(b, ", ".join(sorted(codes[b.doc_type])), None, "hs_codes"),
                    ],
                    suggested_fix="Agree one HS classification with the clearing agent and make the documents consistent.",
                )

    def check_dates(self) -> None:
        inv, bl = self.inv(), self.bl()
        for d in self.docs:
            dt = N.parse_date(d.val("document_date"))
            if dt and dt > self.ctx.today:
                self.add(
                    tier=Tier.warning, severity=Severity.low, rule_code="XCHK.DATE.FUTURE", field="document_date",
                    title=f"{d.label.capitalize()} is dated in the future",
                    values=[_fv(d, d.val("document_date"), None, "document_date")],
                    suggested_fix="Check the document date with the supplier.",
                )
        if inv and bl:
            di = N.parse_date(inv.val("document_date"))
            db = N.parse_date(bl.val("on_board_date")) or N.parse_date(bl.val("document_date"))
            if di and db and di > db:
                self.add(
                    tier=Tier.warning, severity=Severity.medium, rule_code="XCHK.DATE.ORDER", field="document_date",
                    title="Invoice is dated after the bill of lading shipped-on-board date",
                    values=[
                        _fv(inv, inv.val("document_date"), None, "document_date"),
                        _fv(bl, bl.val("on_board_date") or bl.val("document_date"), None, "on_board_date"),
                    ],
                    suggested_fix="Confirm the dates; an invoice normally predates shipment.",
                )

    def check_incoterm_freight(self) -> None:
        term_doc = next((d for d in self.present("commercial_invoice", "bill_of_lading", "packing_list")
                         if N.incoterm(d.val("incoterm"))), None)
        freight_doc = next((d for d in self.present("bill_of_lading", "commercial_invoice")
                            if N.freight_terms(d.val("freight_terms"))), None)
        if not term_doc or not freight_doc:
            return
        term = N.incoterm(term_doc.val("incoterm"))
        fr = N.freight_terms(freight_doc.val("freight_terms"))
        bad = (term in N.FREIGHT_COLLECT_TERMS and fr == "PREPAID") or (
            term in N.FREIGHT_PREPAID_TERMS and fr == "COLLECT"
        )
        if bad:
            self.add(
                tier=Tier.warning, severity=Severity.medium, rule_code="XCHK.INCOTERM.FREIGHT", field="freight_terms",
                title=f"Incoterm {term} does not fit freight {fr.lower() if fr else ''}",
                values=[
                    _fv(term_doc, term_doc.val("incoterm"), None, "incoterm"),
                    _fv(freight_doc, freight_doc.val("freight_terms"), None, "freight_terms"),
                ],
                suggested_fix="Under EXW/FCA/FAS/FOB the buyer pays main freight (collect); under C- and D-terms the "
                "seller does (prepaid). Ask the supplier which is correct and align invoice and B/L.",
            )

    def check_low_confidence_unused(self) -> None:
        """Surface low-confidence key fields that no finding already covers."""
        covered = {(v.document_id, f.field) for f in self.out for v in f.values}
        for d in self.docs:
            for fld in KEY_FIELDS:
                spec = d.f(fld)
                if not spec:
                    continue
                has_value = spec.get("value") is not None or bool(spec.get("values"))
                if has_value and d.conf(fld) < self.ctx.low_conf and (d.document_id, fld) not in covered:
                    self.add(
                        tier=Tier.warning, severity=Severity.low, rule_code="XCHK.LOWCONF", field=fld,
                        title=f"Could not read {fld.replace('_', ' ')} on {d.label} with confidence",
                        values=[_fv(d, d.val(fld), None, fld)],
                        suggested_fix="Check this value against the original document by eye.",
                        needs_human_review=True,
                    )

    def check_missing_documents(self) -> None:
        for t in ("commercial_invoice", "packing_list", "bill_of_lading"):
            if t not in self.by_type:
                self.add(
                    tier=Tier.blocker, severity=Severity.high, rule_code="XCHK.DOC.MISSING", field="document",
                    title=f"No {DOC_LABEL[t]} uploaded",
                    values=[FindingValue(document_id=None, doc_type=t, value=None)],
                    suggested_fix=f"Upload the {DOC_LABEL[t]} so it can be cross-checked.",
                )


def run_crosscheck(docs: list[DocInput], ctx: CaseContext) -> list[FindingDraft]:
    return Engine(docs, ctx).run()
