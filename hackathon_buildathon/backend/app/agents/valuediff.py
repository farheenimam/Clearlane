"""Value-diff gate: LLM-written text may never introduce or alter numbers, units, names or IDs.

`check(text, allowed, required)`:
- every number / ID / code token in `text` must be in the allowed set (built from structured findings),
- every Latin-script token in Urdu/Chinese text must be in the allowed vocabulary,
- every `required` value must appear.
Digits are normalised from Urdu/Arabic-Indic and full-width forms before comparison.
"""
from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass, field

from app.agents.crosscheck.normalize import to_ascii_digits

# Tokens containing at least one digit (numbers, IDs like MSKU1234567, PS-1739, 8539.3200, 12,450.5)
_NUMERIC_TOKEN = re.compile(r"[A-Za-z]*\d[\dA-Za-z,.\-/:]*")
_LATIN_WORD = re.compile(r"[A-Za-z][A-Za-z&'\-]*")

# Vocabulary always allowed in generated text (domain terms, not values)
BASE_VOCAB = {
    "GD", "NTN", "HS", "PSQCA", "PTA", "DRAP", "PFA", "PSW", "LPCO", "SRO", "B/L", "BL", "PL", "KG", "KGS",
    "MT", "PCS", "CTN", "CTNS", "PKG", "PKGS", "USD", "CNY", "EUR", "PKR", "AED", "FOB", "CIF", "CFR", "EXW",
    "FCA", "CPT", "CIP", "DAP", "DPU", "DDP", "FAS", "ISO", "PS", "IEC", "Incoterm", "Incoterms", "invoice",
    "Invoice", "packing", "list", "bill", "of", "lading", "Bill", "Lading", "Packing", "List", "Commercial",
    "commercial", "Pakistan", "Standard", "Standards", "Customs", "customs", "Goods", "Declaration", "WhatsApp",
}


def _norm_num(tok: str) -> str:
    t = to_ascii_digits(tok).strip(".,:;-/").upper()
    # numbers: drop thousands separators and trailing zeros after a decimal point
    if re.fullmatch(r"[\d,]+(\.\d+)?", t):
        t = t.replace(",", "")
        if "." in t:
            t = t.rstrip("0").rstrip(".")
    return t.replace(" ", "")


def _expand_allowed(values: Iterable[str]) -> set[str]:
    out: set[str] = set()
    for v in values:
        if v is None:
            continue
        s = to_ascii_digits(str(v))
        out.add(_norm_num(s))
        for tok in _NUMERIC_TOKEN.findall(s):
            out.add(_norm_num(tok))
            # allow parts of composite IDs ("MSKU1234565, TGHU…" or "8539.3200")
            for part in re.split(r"[,/\s]", tok):
                if part:
                    out.add(_norm_num(part))
    return {x for x in out if x}


@dataclass
class DiffResult:
    ok: bool
    unknown_tokens: list[str] = field(default_factory=list)
    missing_required: list[str] = field(default_factory=list)


def check(text: str, allowed_values: Iterable[str], required_values: Iterable[str] = (),
          allowed_words: Iterable[str] = (), script: str = "latin") -> DiffResult:
    norm_text = to_ascii_digits(text)
    allowed = _expand_allowed(allowed_values)
    unknown: list[str] = []
    for tok in _NUMERIC_TOKEN.findall(norm_text):
        n = _norm_num(tok)
        if not n or n in allowed:
            continue
        # tolerate list numbering like "1." "2)" and step counters "1/3"
        if re.fullmatch(r"\d{1,2}", n) and int(n) <= 20 and n not in allowed:
            continue
        unknown.append(tok)
    if script in ("urdu", "chinese"):
        vocab = {w.lower() for w in BASE_VOCAB} | {w.lower() for w in allowed_words}
        for vv in allowed_values:
            vocab |= {w.lower() for w in _LATIN_WORD.findall(str(vv or ""))}
        for w in _LATIN_WORD.findall(norm_text):
            if w.lower() not in vocab:
                unknown.append(w)
    hay = _norm_num(norm_text.replace(" ", "")) + " " + norm_text.upper()
    hay_nums = {_norm_num(t) for t in _NUMERIC_TOKEN.findall(norm_text)}
    missing = []
    for r in required_values:
        if r is None:
            continue
        rn = _norm_num(str(r))
        if rn and rn not in hay_nums and rn not in hay and str(r).upper() not in norm_text.upper():
            missing.append(str(r))
    return DiffResult(ok=not unknown and not missing, unknown_tokens=unknown, missing_required=missing)
