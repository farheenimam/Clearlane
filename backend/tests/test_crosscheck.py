from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from app.agents.crosscheck import normalize as N
from app.agents.crosscheck.engine import CaseContext, run_crosscheck
from tests.helpers import BASE, IMPORTER, NTN, doc

CTX = CaseContext(importer_name=IMPORTER, importer_ntn=NTN, today=date(2026, 11, 24))


def three(inv: dict | None = None, pl: dict | None = None, bl: dict | None = None):
    return [
        doc("commercial_invoice", **{**BASE, **(inv or {})}),
        doc("packing_list", **{**BASE, **(pl or {})}),
        doc("bill_of_lading", **{**BASE, "freight_terms": "FREIGHT COLLECT", **(bl or {})}),
    ]


def codes(findings):
    return {f.rule_code for f in findings}


# ---------------------------------------------------------------- normalisers
@pytest.mark.parametrize("raw,expected", [
    ("12,450.50", Decimal("12450.50")), ("12.450,50", Decimal("12450.50")), ("1,250", Decimal("1250")),
    ("12 450 KGS", Decimal("12450")), ("۱۲۳۴", Decimal("1234")), (None, None), ("abc", None),
])
def test_parse_number(raw, expected):
    assert N.parse_number(raw) == expected


def test_weights_units():
    assert N.weight_to_kg("5.25", "MT") == Decimal("5250.00")
    assert N.weight_to_kg("5,250 KGS", None) == Decimal("5250")
    assert N.weight_to_kg("1000", "LBS").quantize(Decimal("0.01")) == Decimal("453.59")


def test_incoterm_port_currency():
    assert N.incoterm("C&F Karachi") == "CFR"
    assert N.incoterm("FOB NINGBO") == "FOB"
    assert N.port("Karachi, Pakistan") == "PKKHI" == N.port("PKKHI")
    assert N.port("宁波") == N.port("NINGBO PORT") == "CNNGB"
    assert N.currency("US$") == "USD" and N.currency("RMB") == "CNY"


def test_container_check_digit():
    assert N.container_check_digit_ok("CSQU3054383")  # ISO 6346 reference example
    assert not N.container_check_digit_ok("CSQU3054384")
    assert N.container_numbers(["MSKU 123456-5"]) == ["MSKU1234565"]


def test_names_match():
    assert N.names_match("INDUS HOME APPLIANCES (PVT) LTD", IMPORTER)
    assert not N.names_match("Indus Textile Mills", IMPORTER)


# ---------------------------------------------------------------- engine
def test_clean_set_has_no_blockers():
    out = run_crosscheck(three(), CTX)
    assert not [f for f in out if f.tier == "blocker"], [f.rule_code for f in out]


@pytest.mark.parametrize("override,expected", [
    ({"pl": {"net_weight": "4,060.00"}}, "XCHK.WEIGHT.NET"),
    ({"bl": {"gross_weight": "5.9", "gross_weight_unit": "MT"}}, "XCHK.WEIGHT.GROSS"),
    ({"pl": {"total_quantity": "2400"}}, "XCHK.QTY.TOTAL"),
    ({"pl": {"quantity_unit": "SETS"}}, "XCHK.QTY.TOTAL"),
    ({"bl": {"package_count": "260"}}, "XCHK.PACKAGES.COUNT"),
    ({"inv": {"incoterm": "CIF KARACHI"}}, "XCHK.INCOTERM"),
    ({"pl": {"currency": "CNY"}}, "XCHK.VALUE.CURRENCY"),
    ({"pl": {"total_value": "17,850.00"}}, "XCHK.VALUE.TOTAL"),
    ({"bl": {"port_of_loading": "SHANGHAI"}}, "XCHK.PORT.LOADING"),
    ({"inv": {"port_of_discharge": "PORT QASIM"}}, "XCHK.PORT.DISCHARGE"),
    ({"bl": {"container_numbers": ["TGHU7654320"]}}, "XCHK.CONTAINER.NUMBERS"),
    ({"bl": {"container_numbers": ["MSKU1234566"]}}, "XCHK.CONTAINER.CHECKDIGIT"),
    ({"bl": {"seal_numbers": ["ML-445567"]}}, "XCHK.SEAL.NUMBERS"),
    ({"bl": {"consignee_name": "Indus Textile Mills"}}, "XCHK.CONSIGNEE.NAME"),
    ({"inv": {"consignee_ntn": "7654321-0"}}, "XCHK.CONSIGNEE.NTN"),
    ({"pl": {"net_weight": "5,400.00"}}, "XCHK.WEIGHT.NET_GT_GROSS"),
])
def test_planted_blockers(override, expected):
    out = run_crosscheck(three(**override), CTX)
    assert expected in codes(out)
    f = next(f for f in out if f.rule_code == expected)
    assert f.values and f.suggested_fix


def test_finding_shows_both_values_with_sources():
    out = run_crosscheck(three(pl={"net_weight": "4,060.00"}), CTX)
    f = next(f for f in out if f.rule_code == "XCHK.WEIGHT.NET" and {v.doc_type for v in f.values}
             == {"commercial_invoice", "packing_list"})
    assert sorted(v.value for v in f.values) == ["4,060.00", "4,600.00"]


def test_weight_tolerance_and_unit_conversion_no_false_alarm():
    out = run_crosscheck(three(bl={"gross_weight": "5.25", "gross_weight_unit": "MT"},
                               pl={"gross_weight": "5,250.4"}), CTX)
    assert "XCHK.WEIGHT.GROSS" not in codes(out)


def test_warnings():
    out = run_crosscheck(three(inv={"goods_description": "spare parts", "hs_codes": []},
                               pl={"goods_description": "spare parts", "hs_codes": []},
                               bl={"freight_terms": "FREIGHT PREPAID", "on_board_date": "2026-09-20"}), CTX)
    c = codes(out)
    assert {"XCHK.DESC.VAGUE", "XCHK.HS.MISSING", "XCHK.INCOTERM.FREIGHT", "XCHK.DATE.ORDER"} <= c
    assert all(f.tier == "warning" for f in out if f.rule_code in
               {"XCHK.DESC.VAGUE", "XCHK.HS.MISSING", "XCHK.INCOTERM.FREIGHT", "XCHK.DATE.ORDER"})


def test_container_wise_packing_list():
    two = ["MSKU1234565", "TGHU7654320"]
    out = run_crosscheck(three(pl={"container_numbers": two}, bl={"container_numbers": two},
                               inv={"container_numbers": two}), CTX)
    assert "XCHK.PACKINGLIST.CONTAINER_WISE" in codes(out)
    docs = three(pl={"container_numbers": two, }, bl={"container_numbers": two}, inv={"container_numbers": two})
    docs[1].fields["line_items"] = [
        {"description": "kettle", "container_number": c, "confidence": 0.95, "hs_code": None, "quantity": None,
         "unit": None, "unit_price": None, "amount": None, "packages": None, "net_weight": None,
         "gross_weight": None} for c in two]
    assert "XCHK.PACKINGLIST.CONTAINER_WISE" not in codes(run_crosscheck(docs, CTX))


def test_low_confidence_surfaced_not_trusted():
    docs = three()
    docs[1].fields["net_weight"]["confidence"] = 0.4
    docs[1].fields["net_weight"]["value"] = "4,060.00"
    out = run_crosscheck(docs, CTX)
    f = next(f for f in out if f.rule_code == "XCHK.WEIGHT.NET")
    assert f.needs_human_review


def test_low_confidence_without_conflict_is_flagged():
    docs = three()
    docs[2].fields["seal_numbers"]["confidence"] = 0.5
    out = run_crosscheck(docs, CTX)
    assert any(f.rule_code == "XCHK.LOWCONF" and f.field == "seal_numbers" for f in out)


def test_missing_document_is_blocker():
    out = run_crosscheck(three()[:2], CTX)
    assert any(f.rule_code == "XCHK.DOC.MISSING" for f in out)


def test_invoice_arithmetic():
    docs = three()
    docs[0].fields["line_items"] = [
        {"description": "kettle", "quantity": "2500", "unit_price": "7.50", "amount": "18,705.00",
         "confidence": 0.95, "hs_code": None, "unit": "PCS", "packages": None, "net_weight": None,
         "gross_weight": None, "container_number": None}]
    c = codes(run_crosscheck(docs, CTX))
    assert {"XCHK.VALUE.LINE_SUM", "XCHK.VALUE.LINE_MATH"} <= c


def test_finding_keys_are_stable():
    a = run_crosscheck(three(pl={"net_weight": "4,060.00"}), CTX)
    b = run_crosscheck(three(pl={"net_weight": "4,061.00"}), CTX)
    assert {f.key() for f in a} == {f.key() for f in b}
