"""Test helpers: build Extraction-shaped payloads. TEST CODE ONLY (never imported by app/)."""
from __future__ import annotations

from typing import Any

from app.agents.crosscheck.engine import DocInput
from app.agents.schemas import Extraction

SCALARS = [n for n, f in Extraction.model_fields.items() if f.annotation.__name__ == "XField"]  # type: ignore[union-attr]
LISTS = ["hs_codes", "container_numbers", "seal_numbers"]


def fields(conf: float = 0.97, line_items: list[dict[str, Any]] | None = None,
           certificates: list[dict[str, Any]] | None = None, **values: Any) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for n in SCALARS:
        v = values.get(n)
        out[n] = {"value": None if v is None else str(v), "confidence": conf if v is not None else 1.0,
                  "page": 1, "bbox": None}
    for n in LISTS:
        v = values.get(n) or []
        out[n] = {"values": [str(x) for x in v], "confidence": conf if v else 1.0, "page": 1}
    out["line_items"] = [
        {"description": None, "hs_code": None, "quantity": None, "unit": None, "unit_price": None, "amount": None,
         "packages": None, "net_weight": None, "gross_weight": None, "container_number": None, "confidence": conf,
         **li} for li in (line_items or [])
    ]
    out["certificates"] = certificates or []
    out["suspicious_instructions"] = []
    Extraction.model_validate(out)  # stay schema-valid
    return out


def doc(doc_type: str, document_id: str | None = None, **kw: Any) -> DocInput:
    return DocInput(document_id=document_id or f"doc-{doc_type}", doc_type=doc_type, fields=fields(**kw))


IMPORTER = "Indus Home Appliances (Pvt) Ltd"
NTN = "1234567-8"

# A consistent base shipment used by many tests (values chosen for tests only).
BASE = dict(
    consignee_name="INDUS HOME APPLIANCES (PVT) LTD", consignee_ntn="1234567-8",
    shipper_name="Ningbo Bright Electric Co., Ltd", port_of_loading="NINGBO, CHINA",
    port_of_discharge="KARACHI, PAKISTAN", incoterm="FOB NINGBO", currency="USD", total_value="18,750.00",
    total_quantity="2500", quantity_unit="PCS", package_count="250", package_unit="CTNS",
    gross_weight="5,250.00", gross_weight_unit="KGS", net_weight="4,600.00", net_weight_unit="KGS",
    goods_description="Electric kettle 1.7L stainless steel, model BK-17", hs_codes=["8516.7100"],
    container_numbers=["MSKU1234565"], seal_numbers=["ML-445566"], document_date="2026-10-02",
)
