"""Label / pack artwork check (PDF: later phase). Interface stub only — no rules are implemented or implied."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass
class LabelCheckResult:
    implemented: bool = False
    message: str = (
        "Label and pack artwork checks (Urdu text, halal logo, nutrition information) are a later phase. "
        "No labelling rules have been verified from official sources yet, so nothing is checked."
    )


def check_label(_image_bytes: bytes) -> LabelCheckResult:
    return LabelCheckResult()
