"""Turn raw fetched source bytes into clean text (deterministic, no LLM)."""
from __future__ import annotations

import io
import re

from bs4 import BeautifulSoup
from pypdf import PdfReader

_WS = re.compile(r"[ \t\r\f\v]+")


def html_to_text(raw: bytes) -> str:
    soup = BeautifulSoup(raw, "html.parser")
    for tag in soup(["script", "style", "noscript", "nav", "header", "footer", "form", "svg"]):
        tag.decompose()
    main = soup.find("main") or soup.find("article") or soup.body or soup
    lines = []
    for el in main.find_all(["h1", "h2", "h3", "h4", "p", "li", "tr"]):
        if el.name == "tr":
            txt = " | ".join(c.get_text(" ", strip=True) for c in el.find_all(["td", "th"]))
        else:
            if el.find_parent("tr") is not None:
                continue
            txt = el.get_text(" ", strip=True)
        txt = _WS.sub(" ", txt.replace("�", "-")).strip()
        if txt and txt.strip(" |"):
            lines.append(txt)
    out, seen = [], set()
    for ln in lines:  # drop exact duplicate lines (menus repeated)
        if ln not in seen:
            seen.add(ln)
            out.append(ln)
    return "\n".join(out)


def pdf_to_text(raw: bytes) -> list[str]:
    """Return text per page."""
    reader = PdfReader(io.BytesIO(raw))
    pages = []
    for p in reader.pages:
        t = p.extract_text() or ""
        pages.append("\n".join(_WS.sub(" ", ln).strip() for ln in t.splitlines() if ln.strip()))
    return pages


def raw_to_pages(raw: bytes, ext: str) -> list[str]:
    if ext == "pdf":
        return pdf_to_text(raw)
    return [html_to_text(raw)]
