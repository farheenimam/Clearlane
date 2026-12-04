"""Builds structurally valid but EMPTY payloads for the load-test stub (no fabricated values)."""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from app.agents.schemas import Extraction, IntakeResult


def empty_payload(schema: type[BaseModel]) -> dict[str, Any]:
    if schema is IntakeResult:
        return {"doc_type": "unknown", "language": "en", "legible": True, "blur": 0.0, "skew_deg": 0.0,
                "confidence": 0.0}
    if schema is Extraction:
        out: dict[str, Any] = {}
        for name, f in Extraction.model_fields.items():
            ann = f.annotation
            if name in ("hs_codes", "container_numbers", "seal_numbers"):
                out[name] = {"values": [], "confidence": 0.0, "page": None}
            elif name in ("line_items", "certificates", "suspicious_instructions"):
                out[name] = []
            elif ann is not None:
                out[name] = {"value": None, "confidence": 0.0, "page": None, "bbox": None}
        return out
    # generic: fill required string fields with "" and lists with []
    payload: dict[str, Any] = {}
    for name, f in schema.model_fields.items():
        if f.is_required():
            payload[name] = [] if "list" in str(f.annotation) else ""
    return payload
