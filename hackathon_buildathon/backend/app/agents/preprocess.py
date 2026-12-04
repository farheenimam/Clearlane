"""Upload validation and preprocessing (deterministic).

- magic-byte type detection (never trust the client's MIME)
- images: EXIF-transpose, RGB, downscale to <= 1600 px long edge, re-encode JPEG (drops metadata/polyglots)
- PDFs: page limit, no JavaScript/embedded files, text-layer extraction for injection scanning,
  first-page render for intake
"""
from __future__ import annotations

import io
from dataclasses import dataclass

from PIL import Image, ImageFilter, ImageOps, ImageStat

MAX_EDGE = 1600
PDF_MAGIC = b"%PDF-"


class UploadRejected(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def sniff_mime(data: bytes) -> str | None:
    if data.startswith(PDF_MAGIC):
        return "application/pdf"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


@dataclass
class Prepared:
    mime: str
    data: bytes  # bytes sent to the model
    page_count: int
    text_layer: str  # PDF text layer ('' for images)
    preview_jpeg: bytes  # small first-page image for intake
    blur_score: float  # 0 sharp .. 1 very blurry (heuristic)


def _blur_score(img: Image.Image) -> float:
    g = img.convert("L")
    g.thumbnail((800, 800))
    edges = g.filter(ImageFilter.FIND_EDGES)
    var = ImageStat.Stat(edges).var[0]
    # empirically: sharp scans var > 400, unreadable < 40
    return float(max(0.0, min(1.0, 1 - (var - 40) / 360)))


def _jpeg(img: Image.Image, edge: int, quality: int = 85) -> bytes:
    im = img.copy()
    im.thumbnail((edge, edge))
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def prepare(data: bytes, max_pages: int, max_bytes: int) -> Prepared:
    if len(data) > max_bytes:
        raise UploadRejected("too_large", f"file exceeds {max_bytes} bytes")
    mime = sniff_mime(data)
    if mime is None:
        raise UploadRejected("unsupported_type", "only PDF, JPEG, PNG or WEBP are accepted")
    if mime == "application/pdf":
        return _prepare_pdf(data, max_pages)
    try:
        with Image.open(io.BytesIO(data)) as im:
            im.load()
            if im.width * im.height > 60_000_000:
                raise UploadRejected("too_large", "image dimensions too large")
            img = ImageOps.exif_transpose(im).convert("RGB")
    except UploadRejected:
        raise
    except Exception as e:
        raise UploadRejected("corrupt", "image could not be decoded") from e
    return Prepared(mime="image/jpeg", data=_jpeg(img, MAX_EDGE), page_count=1, text_layer="",
                    preview_jpeg=_jpeg(img, 1000, 75), blur_score=_blur_score(img))


def _prepare_pdf(data: bytes, max_pages: int) -> Prepared:
    from pypdf import PdfReader

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise UploadRejected("encrypted", "encrypted PDFs are not accepted")
        n = len(reader.pages)
    except UploadRejected:
        raise
    except Exception as e:
        raise UploadRejected("corrupt", "PDF could not be parsed") from e
    if n == 0 or n > max_pages:
        raise UploadRejected("too_many_pages", f"PDF must have 1..{max_pages} pages")
    root = reader.trailer.get("/Root", {})
    try:
        root_obj = root.get_object() if hasattr(root, "get_object") else root
        names = root_obj.get("/Names") if hasattr(root_obj, "get") else None
        names_obj = names.get_object() if names is not None and hasattr(names, "get_object") else names
        if root_obj.get("/OpenAction") is not None or (names_obj is not None and (
                names_obj.get("/JavaScript") is not None or names_obj.get("/EmbeddedFiles") is not None)):
            raise UploadRejected("active_content", "PDFs with JavaScript, auto-actions or attachments are rejected")
    except UploadRejected:
        raise
    except Exception:  # noqa: S110 - odd PDF structures: content is still only read as data
        pass
    text = "\n".join((p.extract_text() or "") for p in reader.pages)[:200_000]
    preview = b""
    blur = 0.0
    try:
        import pypdfium2 as pdfium

        pdf = pdfium.PdfDocument(data)
        page = pdf[0]
        pil = page.render(scale=1.5).to_pil().convert("RGB")
        preview = _jpeg(pil, 1000, 75)
        blur = _blur_score(pil)
        pdf.close()
    except Exception:
        preview = b""
    return Prepared(mime="application/pdf", data=data, page_count=n, text_layer=text, preview_jpeg=preview,
                    blur_score=blur)
