"""Pre-filled GD checklist for the clearing agent (PDF section 6). Deterministic; no LLM."""
from __future__ import annotations

import html
from datetime import UTC, datetime
from typing import Any

from app.agents.crosscheck.engine import DocInput

ITEMS: list[tuple[str, str, tuple[str, ...]]] = [
    # key, label, preferred source doc order
    ("consignee_name", "Importer / consignee", ("bill_of_lading", "commercial_invoice")),
    ("consignee_ntn", "Importer NTN", ("commercial_invoice", "bill_of_lading")),
    ("shipper_name", "Exporter / shipper", ("bill_of_lading", "commercial_invoice")),
    ("document_number", "Invoice number", ("commercial_invoice",)),
    ("document_date", "Invoice date", ("commercial_invoice",)),
    ("total_value", "Invoice value", ("commercial_invoice",)),
    ("currency", "Currency", ("commercial_invoice",)),
    ("incoterm", "Incoterm", ("commercial_invoice", "bill_of_lading")),
    ("freight_terms", "Freight terms", ("bill_of_lading",)),
    ("port_of_loading", "Port of loading", ("bill_of_lading", "commercial_invoice")),
    ("port_of_discharge", "Port of discharge", ("bill_of_lading", "commercial_invoice")),
    ("vessel_voyage", "Vessel / voyage", ("bill_of_lading",)),
    ("on_board_date", "Shipped on board", ("bill_of_lading",)),
    ("container_numbers", "Container numbers", ("bill_of_lading", "packing_list")),
    ("seal_numbers", "Seal numbers", ("bill_of_lading", "packing_list")),
    ("package_count", "Packages", ("bill_of_lading", "packing_list")),
    ("gross_weight", "Gross weight", ("bill_of_lading", "packing_list")),
    ("net_weight", "Net weight", ("packing_list", "commercial_invoice")),
    ("total_quantity", "Quantity", ("commercial_invoice", "packing_list")),
    ("goods_description", "Goods description", ("commercial_invoice",)),
    ("hs_codes", "HS / PCT codes", ("commercial_invoice", "packing_list")),
]
UNIT_OF = {"gross_weight": "gross_weight_unit", "net_weight": "net_weight_unit", "total_quantity": "quantity_unit",
           "package_count": "package_unit"}


def build_checklist(case: dict[str, Any], docs: list[DocInput], findings: list[dict[str, Any]],
                    low_conf: float = 0.8) -> dict[str, Any]:
    by_type = {d.doc_type: d for d in docs}
    open_by_field: dict[str, list[dict[str, Any]]] = {}
    for f in findings:
        open_by_field.setdefault(f["field"].split(".")[0], []).append(f)
    items = []
    for key, label, order in ITEMS:
        src = next((by_type[t] for t in order if t in by_type and by_type[t].val(key)), None)
        value = None
        if src:
            value = src.val(key)
            if key in UNIT_OF and src.val(UNIT_OF[key]):
                value = f"{value} {src.val(UNIT_OF[key])}"
        related = open_by_field.get(key, [])
        status = "ok"
        note = None
        if any(f["status"] in ("open", "reopened") for f in related):
            status = "check"
            note = "; ".join(f["title"] for f in related if f["status"] in ("open", "reopened"))[:300]
        elif any(f["status"] == "overridden" for f in related):
            status = "overridden"
            note = "Finding overridden by a user (see audit log)"
        if value is None:
            status = "missing" if status == "ok" else status
        elif src and src.conf(key) < low_conf and status == "ok":
            status = "check"
            note = "Low extraction confidence; verify against the original"
        if key == "consignee_name" and value is None:
            value = case["importer_name"]
        if key == "consignee_ntn" and value is None:
            value, status, note = case["importer_ntn"], "check", "NTN not printed on documents; from case record"
        items.append({"key": key, "label": label, "value": value,
                      "source_doc": src.doc_type if src else None, "status": status, "note": note})
    permits = [f for f in findings if f["tier"] == "pk_specific"]
    for f in permits:
        items.append({
            "key": f"permit:{f['rule_code']}", "label": "Permit / regulatory approval",
            "value": next((v.get("value") for v in f["values"] if v.get("doc_type") == "required"), None),
            "source_doc": None,
            "status": "overridden" if f["status"] == "overridden" else ("check" if f["status"] in ("open", "reopened")
                                                                         else "ok"),
            "note": f["title"],
        })
    open_blockers = sum(1 for f in findings if f["tier"] == "blocker" and f["status"] in ("open", "reopened"))
    return {"case_id": case["id"], "generated_at": datetime.now(UTC).isoformat(), "items": items,
            "open_blockers": open_blockers}


def render_html(cl: dict[str, Any], case: dict[str, Any]) -> str:
    e = html.escape
    rows = "".join(
        f"<tr class='{e(i['status'])}'><td>{e(i['label'])}</td><td>{e(str(i['value'] or '—'))}</td>"
        f"<td>{e(i['source_doc'] or '')}</td><td>{e(i['status'])}</td><td>{e(i['note'] or '')}</td></tr>"
        for i in cl["items"]
    )
    return (
        "<!doctype html><html><head><meta charset='utf-8'><title>GD checklist</title><style>"
        "body{font:14px system-ui;margin:24px}table{border-collapse:collapse;width:100%}"
        "td,th{border:1px solid #ccc;padding:6px;text-align:left}.check{background:#fff4e5}"
        ".missing{background:#fdecea}.overridden{background:#eef}</style></head><body>"
        f"<h1>GD checklist — {e(case['title'])}</h1><p>Importer: {e(case['importer_name'])} · NTN "
        f"{e(case['importer_ntn'])} · Open blockers: {cl['open_blockers']} · Generated {e(cl['generated_at'])}</p>"
        "<table><thead><tr><th>Item</th><th>Value</th><th>Source</th><th>Status</th><th>Note</th></tr></thead>"
        f"<tbody>{rows}</tbody></table></body></html>"
    )
