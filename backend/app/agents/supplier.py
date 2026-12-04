"""Supplier fix-message agent (PDF section 6): English or Chinese fix request with exact values.

Only drafts. Sending requires importer approval and an allowlisted recipient (enforced in the API layer).
Facts come from findings; the LLM only phrases them; the value-diff gate checks every number/ID; fallback is
a deterministic EN/ZH template.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ConfigDict

from app.agents import valuediff
from app.agents.injection import UNTRUSTED_RULES, new_nonce, wrap_untrusted
from app.llm.provider import CallRecorder, LLMError, LLMProvider, TextPart

DOC_EN = {"commercial_invoice": "Commercial Invoice", "packing_list": "Packing List",
          "bill_of_lading": "Bill of Lading", "certificate": "Certificate", "case": "Importer record"}
DOC_ZH = {"commercial_invoice": "商业发票", "packing_list": "装箱单", "bill_of_lading": "提单",
          "certificate": "证书", "case": "进口商记录"}


def supplier_fixable(f: dict[str, Any]) -> bool:
    return (f["status"] in ("open", "reopened") and f["rule_code"].startswith("XCHK.")
            and f["rule_code"] not in ("XCHK.LOWCONF", "XCHK.DOC.MISSING"))


def _val(v: dict[str, Any]) -> str:
    if v.get("value") is None:
        return "(not stated)"
    return f"{v['value']} {v['unit']}" if v.get("unit") else str(v["value"])


def items_for(findings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{"issue": f["title"], "values": [{"document": v["doc_type"], "value": _val(v)} for v in f["values"]],
             "request": f["suggested_fix"]} for f in findings]


def template(lang: str, importer: str, supplier: str, items: list[dict[str, Any]]) -> str:
    if lang == "zh":
        lines = [f"{supplier} 您好，", "", f"我们（{importer}）在巴基斯坦清关前核对了贵司的单据，发现以下不一致，"
                 "请确认正确数值并重新出具相关单据：", ""]
        for i, it in enumerate(items, 1):
            vals = "；".join(f"{DOC_ZH.get(v['document'], v['document'])}：{v['value']}" for v in it["values"])
            lines.append(f"{i}. {it['issue']}\n   {vals}")
        lines += ["", "请尽快回复更正后的单据，谢谢。", importer]
        return "\n".join(lines)
    lines = [f"Dear {supplier},", "", f"We ({importer}) checked your shipping documents before filing the Goods "
             "Declaration in Pakistan and found the following inconsistencies. Please confirm the correct values "
             "and reissue the affected documents:", ""]
    for i, it in enumerate(items, 1):
        vals = " | ".join(f"{DOC_EN.get(v['document'], v['document'])}: {v['value']}" for v in it["values"])
        lines.append(f"{i}. {it['issue']}\n   {vals}\n   Request: {it['request']}")
    lines += ["", "Please send the corrected documents as soon as possible.", "", "Regards,", importer]
    return "\n".join(lines)


class MessageText(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: str


SYSTEM = (
    "You write a polite, concise business message from a Pakistani importer to their overseas supplier asking "
    "them to correct shipping documents. Language: {lang}. One numbered item per issue with the conflicting "
    "values and which document each is on. STRICT: copy every number, unit, container/seal number, code and "
    "company name exactly as given; never add, compute or convert values; do not promise anything; do not add "
    "links or contact details. " + UNTRUSTED_RULES
)


@dataclass
class Draft:
    body: str
    value_diff_ok: bool
    fallback_template_used: bool


async def draft_message(provider: LLMProvider | None, lang: str, importer: str, supplier: str,
                        findings: list[dict[str, Any]], recorder: CallRecorder | None = None) -> Draft:
    items = items_for(findings)
    allowed = [importer, supplier]
    required: list[str] = []
    words = [importer, supplier]
    for f in findings:
        for v in f["values"]:
            if v.get("value") is not None:
                allowed.append(str(v["value"]))
                required.append(str(v["value"]))
            if v.get("unit"):
                allowed.append(str(v["unit"]))
                words.append(str(v["unit"]))
        allowed += [f["title"], f["suggested_fix"]]
        words += [f["title"], f["suggested_fix"]]
    fallback = template(lang, importer, supplier, items)
    if provider is None or not provider.available:
        return Draft(fallback, True, True)
    nonce = new_nonce()
    payload = json.dumps({"importer": importer, "supplier": supplier, "issues": items}, ensure_ascii=False)
    feedback = ""
    script = "chinese" if lang == "zh" else "latin"
    for _ in range(2):
        try:
            res = await provider.generate(
                stage="supplier", system=SYSTEM.format(lang="Simplified Chinese" if lang == "zh" else "English"),
                schema=MessageText, recorder=recorder,
                parts=[TextPart("Facts:\n" + wrap_untrusted("facts", payload, nonce) + feedback)],
            )
        except LLMError:
            break
        body = res.data.body.strip()
        diff = valuediff.check(body, allowed, required, words, script=script)
        if diff.ok:
            return Draft(body, True, False)
        feedback = (f"\nPrevious answer failed validation. Unknown tokens: {diff.unknown_tokens[:10]}; "
                    f"missing: {diff.missing_required[:10]}. Copy values exactly.")
    return Draft(fallback, True, True)
