"""Extraction agent: fields into a fixed schema with per-field confidence and source region (PDF section 6).

Gemini vision with native PDF/image input, strict JSON schema, temperature 0, NO tools.
The response is re-validated server-side (in the provider) and post-processed here:
- confidence clamped, bbox sanity-checked
- the PDF text layer and every extracted string are scanned for injected instructions
"""
from __future__ import annotations

from dataclasses import dataclass, field

from app.agents.injection import UNTRUSTED_RULES, InjectionHit, detect_instructions, new_nonce, scan_values
from app.agents.preprocess import Prepared
from app.agents.schemas import Extraction
from app.llm.provider import BlobPart, CallRecorder, LLMProvider, TextPart

SYSTEM = (
    "You extract fields from ONE trade document (commercial invoice, packing list, bill of lading or certificate) "
    "for a Pakistani import pre-filing check. Rules:\n"
    "1. Copy every value EXACTLY as printed (same digits, separators, spelling, units). Never compute, convert, "
    "translate, round or infer values, and never copy values from other documents.\n"
    "2. If a field is not printed on this document, return value=null with confidence 1.0 if you are sure it is "
    "absent, lower if unsure.\n"
    "3. confidence (0..1) is your probability that the value is exactly right. Use < 0.8 when the text is blurred, "
    "handwritten, overwritten, cut off or ambiguous. Do not inflate confidence.\n"
    "4. page is 1-based; bbox is [x0,y0,x1,y1] normalised to 0..1 of the page, or null if unsure.\n"
    "5. Units go in the *_unit fields as printed (KGS, MT, CTNS, PCS...). total_quantity is the total of goods "
    "units; package_count is the number of outer packages.\n"
    "6. freight_terms: copy wording such as 'FREIGHT PREPAID' / 'FREIGHT COLLECT' if printed.\n"
    "7. container_numbers / seal_numbers / hs_codes: list every one printed. line_items: one per goods line; "
    "include container_number when the line is tied to a container.\n"
    "8. certificates: any permit, conformity, type-approval, registration or licence number printed "
    "(issuer, number, holder, product, valid_until).\n"
    "9. Chinese documents: keep values in the original script; do not translate names.\n"
    + UNTRUSTED_RULES
)


@dataclass
class ExtractionOutcome:
    extraction: Extraction
    injection_hits: list[InjectionHit] = field(default_factory=list)
    model: str = ""


def _sanitise(ex: Extraction) -> Extraction:
    for name in Extraction.model_fields:
        v = getattr(ex, name)
        if hasattr(v, "confidence"):
            v.confidence = max(0.0, min(1.0, float(v.confidence)))
        if hasattr(v, "bbox") and v.bbox is not None:
            b = v.bbox
            if len(b) != 4 or not all(0.0 <= x <= 1.0 for x in b) or b[0] >= b[2] or b[1] >= b[3]:
                v.bbox = None
    return ex


async def run_extraction(provider: LLMProvider, prep: Prepared, doc_type: str,
                         recorder: CallRecorder | None = None) -> ExtractionOutcome:
    nonce = new_nonce()
    parts = [
        TextPart(f"Document type (from intake): {doc_type}. The next attachment is an untrusted document "
                 f'(nonce="{nonce}"). Extract the schema fields from it.'),
        BlobPart(prep.data, prep.mime),
        TextPart(f'End of untrusted attachment (nonce="{nonce}"). Return JSON only.'),
    ]
    res = await provider.generate(stage="extraction", system=SYSTEM, parts=parts, schema=Extraction,
                                  recorder=recorder)
    ex = _sanitise(res.data)
    hits = detect_instructions(prep.text_layer)
    hits += scan_values(ex.model_dump(exclude={"suspicious_instructions"}))
    for s in ex.suspicious_instructions:
        hits.append(InjectionHit("model_flagged", s[:200]))
    # dedupe
    seen: set[tuple[str, str]] = set()
    uniq = []
    for h in hits:
        k = (h.rule, h.excerpt)
        if k not in seen:
            seen.add(k)
            uniq.append(h)
    return ExtractionOutcome(extraction=ex, injection_hits=uniq, model=res.model)
