"""Deterministic normalisers used by the cross-check engine. No LLM, no I/O."""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

# ---------- numbers ----------
_NUM = re.compile(r"[-+]?\d[\d,.\s']*")
_DIGIT_MAP = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩０１２３４５６７８９", "0123456789" * 3)


def to_ascii_digits(s: str) -> str:
    return s.translate(_DIGIT_MAP)


def parse_number(raw: object) -> Decimal | None:
    """Parse '12,450.50', '12.450,50', '12 450', '1,250' into Decimal. None if absent/ambiguous."""
    if raw is None:
        return None
    if isinstance(raw, (int, float, Decimal)):
        return Decimal(str(raw))
    s = to_ascii_digits(str(raw)).strip()
    m = _NUM.search(s)
    if not m:
        return None
    tok = m.group(0).strip().replace(" ", "").replace("'", "")
    if "," in tok and "." in tok:
        if tok.rfind(",") > tok.rfind("."):  # European 1.234,56
            tok = tok.replace(".", "").replace(",", ".")
        else:
            tok = tok.replace(",", "")
    elif "," in tok:
        parts = tok.split(",")
        # "1,250" / "12,450" thousands vs "12,5" decimal
        if all(len(p) == 3 for p in parts[1:]):
            tok = tok.replace(",", "")
        else:
            tok = tok.replace(",", ".")
    elif tok.count(".") > 1:
        tok = tok.replace(".", "")
    try:
        return Decimal(tok)
    except InvalidOperation:
        return None


# ---------- units ----------
WEIGHT_FACTORS_KG = {
    "kg": Decimal(1), "kgs": Decimal(1), "kilogram": Decimal(1), "kilograms": Decimal(1), "kilo": Decimal(1),
    "mt": Decimal(1000), "ton": Decimal(1000), "tons": Decimal(1000), "tonne": Decimal(1000),
    "tonnes": Decimal(1000), "t": Decimal(1000),
    "lb": Decimal("0.45359237"), "lbs": Decimal("0.45359237"), "pound": Decimal("0.45359237"),
    "pounds": Decimal("0.45359237"),
    "g": Decimal("0.001"), "gram": Decimal("0.001"), "grams": Decimal("0.001"),
    "公斤": Decimal(1), "千克": Decimal(1), "吨": Decimal(1000),
}

COUNT_UNITS = {
    "pcs": "PCS", "pc": "PCS", "piece": "PCS", "pieces": "PCS", "nos": "PCS", "no": "PCS", "units": "PCS",
    "unit": "PCS", "set": "SET", "sets": "SET", "件": "PCS", "个": "PCS", "台": "PCS", "套": "SET",
    "ctn": "CTN", "ctns": "CTN", "carton": "CTN", "cartons": "CTN", "箱": "CTN",
    "pkg": "PKG", "pkgs": "PKG", "package": "PKG", "packages": "PKG", "packs": "PKG",
    "plt": "PLT", "plts": "PLT", "pallet": "PLT", "pallets": "PLT", "托": "PLT",
    "bag": "BAG", "bags": "BAG", "drum": "DRM", "drums": "DRM", "roll": "ROLL", "rolls": "ROLL",
    "bale": "BALE", "bales": "BALE", "box": "BOX", "boxes": "BOX", "case": "CASE", "cases": "CASE",
    "kg": "KG", "kgs": "KG", "mt": "MT", "dozen": "DOZ", "doz": "DOZ", "pair": "PR", "pairs": "PR",
}


def _unit_key(unit: object) -> str:
    return re.sub(r"[^a-z一-鿿]", "", str(unit or "").lower())


def weight_to_kg(value: object, unit: object) -> Decimal | None:
    n = parse_number(value)
    if n is None:
        return None
    u = _unit_key(unit) if unit else ""
    if not u:
        # unit may be embedded in the value ("12,450 KGS")
        u = _unit_key(re.sub(r"[\d,.\s]", "", str(value)))
    factor = WEIGHT_FACTORS_KG.get(u or "kg")
    return None if factor is None else n * factor


def count_unit(unit: object) -> str | None:
    u = _unit_key(unit)
    if not u:
        return None
    return COUNT_UNITS.get(u, u.upper())


# ---------- currency ----------
CURRENCY_ALIASES = {
    "US$": "USD", "$": "USD", "USD": "USD", "USDOLLAR": "USD", "USDOLLARS": "USD", "DOLLAR": "USD",
    "RMB": "CNY", "CNY": "CNY", "YUAN": "CNY", "¥": "CNY", "人民币": "CNY", "美元": "USD",
    "EUR": "EUR", "€": "EUR", "EURO": "EUR", "PKR": "PKR", "RS": "PKR", "AED": "AED", "GBP": "GBP",
    "£": "GBP", "JPY": "JPY",
}


def currency(raw: object) -> str | None:
    if raw is None:
        return None
    s = str(raw).strip().upper().replace(" ", "").replace(".", "")
    if s in CURRENCY_ALIASES:
        return CURRENCY_ALIASES[s]
    for k, v in CURRENCY_ALIASES.items():
        if k and k in s:
            return v
    return s[:3] if re.fullmatch(r"[A-Z]{3}", s[:3] or "") else None


# ---------- incoterms ----------
INCOTERMS = {"EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP", "DAT", "DDU"}
INCOTERM_ALIASES = {"C&F": "CFR", "CNF": "CFR", "C+F": "CFR", "CANDF": "CFR", "FREEONBOARD": "FOB"}
# Freight paid by buyer (collect) vs seller (prepaid), by Incoterms 2020 group.
FREIGHT_COLLECT_TERMS = {"EXW", "FCA", "FAS", "FOB"}
FREIGHT_PREPAID_TERMS = {"CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP", "DAT", "DDU"}


def incoterm(raw: object) -> str | None:
    if raw is None:
        return None
    s = str(raw).upper()
    compact = re.sub(r"[\s.]", "", s)
    for k, v in INCOTERM_ALIASES.items():
        if k in compact:
            return v
    for tok in re.findall(r"[A-Z]{3}", s):
        if tok in INCOTERMS:
            return tok
    return None


def freight_terms(raw: object) -> str | None:
    if raw is None:
        return None
    s = str(raw).lower()
    if "prepaid" in s or "pre-paid" in s or "预付" in s:
        return "PREPAID"
    if "collect" in s or "到付" in s:
        return "COLLECT"
    return None


# ---------- ports (UN/LOCODE aliases; normalisation only, not regulation) ----------
PORT_ALIASES = {
    "PKKHI": ["KARACHI", "KARACHI PORT", "KICT", "SAPT", "PICT", "QICT"],
    "PKBQM": ["PORT QASIM", "QASIM", "BIN QASIM", "MUHAMMAD BIN QASIM"],
    "PKGWD": ["GWADAR"],
    "CNSHA": ["SHANGHAI", "上海"],
    "CNNGB": ["NINGBO", "宁波"],
    "CNSZX": ["SHENZHEN", "深圳"],
    "CNYTN": ["YANTIAN", "盐田"],
    "CNSHK": ["SHEKOU", "蛇口"],
    "CNTAO": ["QINGDAO", "青岛"],
    "CNTXG": ["TIANJIN", "XINGANG", "天津"],
    "CNCAN": ["GUANGZHOU", "HUANGPU", "NANSHA", "广州"],
    "CNXMN": ["XIAMEN", "厦门"],
    "AEJEA": ["JEBEL ALI"],
    "AEDXB": ["DUBAI"],
    "SGSIN": ["SINGAPORE"],
    "MYPKG": ["PORT KLANG", "KLANG"],
    "INNSA": ["NHAVA SHEVA", "JAWAHARLAL NEHRU"],
    "TRIST": ["ISTANBUL"],
    "DEHAM": ["HAMBURG"],
    "NLRTM": ["ROTTERDAM"],
}
_LOCODE = re.compile(r"\b([A-Z]{2})\s?([A-Z0-9]{3})\b")


def port(raw: object) -> str | None:
    """Return UN/LOCODE if recognisable, else the cleaned upper-case name."""
    if raw is None:
        return None
    s = re.sub(r"\s+", " ", str(raw).upper()).strip(" ,.")
    if not s:
        return None
    for code, names in PORT_ALIASES.items():
        if code in s.replace(" ", ""):
            return code
        for n in names:
            if n in s:
                return code
    m = _LOCODE.search(s)
    if m and m.group(1) + m.group(2) in PORT_ALIASES:
        return m.group(1) + m.group(2)
    return re.sub(r",?\s*(PAKISTAN|CHINA|P\.?R\.? ?CHINA|PRC|UAE|PORT)\b", "", s).strip(" ,.") or s


# ---------- party names ----------
_SUFFIXES = {
    "LTD", "LIMITED", "PVT", "PRIVATE", "CO", "COMPANY", "CORP", "CORPORATION", "INC", "LLC", "PLC", "SMC",
    "THE", "AND", "OF", "M/S", "MS", "MESSRS", "TRADING", "ENTERPRISES", "INTERNATIONAL", "INTL",
}


def name_tokens(raw: object) -> frozenset[str]:
    s = re.sub(r"[^A-Z0-9一-鿿 ]", " ", str(raw or "").upper())
    return frozenset(t for t in s.split() if t not in _SUFFIXES and len(t) > 1)


def names_match(a: object, b: object, threshold: float = 0.75) -> bool:
    ta, tb = name_tokens(a), name_tokens(b)
    if not ta or not tb:
        return False
    jacc = len(ta & tb) / len(ta | tb)
    contained = ta <= tb or tb <= ta
    return jacc >= threshold or (contained and min(len(ta), len(tb)) >= 2)


def ntn(raw: object) -> str | None:
    if raw is None:
        return None
    s = re.sub(r"[^0-9A-Za-z]", "", to_ascii_digits(str(raw))).upper()
    return s or None


# ---------- containers (ISO 6346) ----------
_CONTAINER = re.compile(r"\b([A-Z]{3}[UJZ])\s?-?(\d{6})\s?-?(\d)\b")
_ISO_LETTER_VALUES = {}
_v = 10
for _c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
    if _v % 11 == 0:
        _v += 1
    _ISO_LETTER_VALUES[_c] = _v
    _v += 1


def container_numbers(raw: object) -> list[str]:
    if raw is None:
        return []
    items = raw if isinstance(raw, list) else [raw]
    out: list[str] = []
    for it in items:
        for m in _CONTAINER.finditer(str(it).upper()):
            cn = m.group(1) + m.group(2) + m.group(3)
            if cn not in out:
                out.append(cn)
    return out


def container_check_digit_ok(cn: str) -> bool:
    if not re.fullmatch(r"[A-Z]{4}\d{7}", cn):
        return False
    total = 0
    for i, ch in enumerate(cn[:10]):
        val = _ISO_LETTER_VALUES[ch] if ch.isalpha() else int(ch)
        total += val * (2**i)
    check = total % 11 % 10
    return check == int(cn[10])


def seal_numbers(raw: object) -> list[str]:
    if raw is None:
        return []
    items = raw if isinstance(raw, list) else re.split(r"[,;/\n]", str(raw))
    out = []
    for it in items:
        s = re.sub(r"[^A-Z0-9]", "", str(it).upper())
        if len(s) >= 4 and s not in out:
            out.append(s)
    return out


# ---------- HS codes ----------
def hs_code(raw: object) -> str | None:
    if raw is None:
        return None
    digits = re.sub(r"\D", "", to_ascii_digits(str(raw)))
    return digits if len(digits) >= 4 else None


# ---------- dates ----------
_DATE_FORMATS = (
    "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y", "%Y/%m/%d", "%d %b %Y", "%d %B %Y", "%b %d, %Y",
    "%B %d, %Y", "%d-%b-%Y", "%d-%b-%y", "%d %b, %Y", "%Y年%m月%d日",
)


def parse_date(raw: object) -> date | None:
    if raw is None:
        return None
    s = to_ascii_digits(str(raw)).strip().replace("  ", " ")
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    m = re.search(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    if m:
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            return None
    return None


@dataclass(frozen=True)
class Tolerance:
    weight_abs_kg: Decimal = Decimal("0.5")
    weight_rel: Decimal = Decimal("0.001")  # 0.1 %
    value_abs: Decimal = Decimal("0.01")

    def weight_equal(self, a: Decimal, b: Decimal) -> bool:
        return abs(a - b) <= max(self.weight_abs_kg, self.weight_rel * max(abs(a), abs(b)))


def fmt_decimal(d: Decimal | None) -> str | None:
    if d is None:
        return None
    q = d.normalize()
    s = format(q, "f")
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s
