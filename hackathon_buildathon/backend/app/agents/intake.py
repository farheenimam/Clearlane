"""Intake agent: document type, language and image quality (PDF section 6). No tools."""
from __future__ import annotations

from app.agents.injection import UNTRUSTED_RULES, new_nonce
from app.agents.preprocess import Prepared
from app.agents.schemas import IntakeResult
from app.llm.provider import BlobPart, CallRecorder, LLMProvider, TextPart

SYSTEM = (
    "You classify trade documents for a Pakistani importer before customs filing. "
    "Return JSON only, matching the schema. doc_type is one of: commercial_invoice, packing_list, "
    "bill_of_lading, certificate (permit/conformity/type-approval/registration certificate), unknown. "
    "language is the ISO 639-1 code of the main language (en, zh, ur, ...). legible=false if key numbers cannot be "
    "read. blur: 0 sharp to 1 unreadable. skew_deg: rotation of the page. confidence: your certainty in doc_type. "
    + UNTRUSTED_RULES
)


async def run_intake(provider: LLMProvider, prep: Prepared, recorder: CallRecorder | None = None) -> IntakeResult:
    nonce = new_nonce()
    parts = [
        TextPart(f'The next attachment is an untrusted document image (nonce="{nonce}"). Classify it.'),
        BlobPart(prep.preview_jpeg or prep.data, "image/jpeg" if prep.preview_jpeg else prep.mime),
        TextPart(f'End of untrusted attachment (nonce="{nonce}").'),
    ]
    res = await provider.generate(stage="intake", system=SYSTEM, parts=parts, schema=IntakeResult, recorder=recorder)
    out: IntakeResult = res.data
    # Combine the model's view with the deterministic blur heuristic (take the worse of the two).
    out.blur = max(out.blur, round(prep.blur_score, 2))
    if out.blur > 0.85:
        out.legible = False
    return out
