"""Fetch official rule sources listed in data/rules/sources.yaml.

Stores raw bytes as data/rules/raw/<sha256>.<ext> and appends metadata to data/rules/fetch_log.json.
Never invents content: failures are recorded with their HTTP status / error class.
Usage: uv run python -m app.ingest.fetch [source_id ...]
"""
from __future__ import annotations

import hashlib
import json
import shutil
import sys
from datetime import UTC, datetime
from pathlib import Path

import httpx
import yaml

ROOT = Path(__file__).resolve().parents[3]
RULES_DIR = ROOT / "data" / "rules"
RAW_DIR = RULES_DIR / "raw"
LOG_PATH = RULES_DIR / "fetch_log.json"
UA = "ImportCheckRulesBot/0.1 (official-source verification; +https://example.invalid/bot)"


def load_sources() -> list[dict]:
    with open(RULES_DIR / "sources.yaml", encoding="utf-8") as f:
        return list(yaml.safe_load(f)["sources"])


def load_log() -> dict:
    if LOG_PATH.exists():
        return dict(json.loads(LOG_PATH.read_text(encoding="utf-8")))
    return {}


def _ext(content_type: str, url: str) -> str:
    if "pdf" in content_type or url.lower().endswith(".pdf"):
        return "pdf"
    return "html"


def fetch_one(src: dict, client: httpx.Client) -> dict:
    now = datetime.now(UTC).isoformat()
    if src.get("manual_path"):
        p = ROOT / src["manual_path"]
        data = p.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        ext = p.suffix.lstrip(".") or "bin"
        RAW_DIR.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, RAW_DIR / f"{sha}.{ext}")
        return {"ok": True, "fetched_at": now, "sha256": sha, "ext": ext, "http_status": None,
                "via": "manual", "bytes": len(data)}
    try:
        r = client.get(src["url"])
    except httpx.HTTPError as e:
        return {"ok": False, "fetched_at": now, "error": type(e).__name__}
    if r.status_code != 200:
        return {"ok": False, "fetched_at": now, "http_status": r.status_code}
    data = r.content
    sha = hashlib.sha256(data).hexdigest()
    ext = _ext(r.headers.get("content-type", ""), src["url"])
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    (RAW_DIR / f"{sha}.{ext}").write_bytes(data)
    return {"ok": True, "fetched_at": now, "sha256": sha, "ext": ext, "http_status": 200,
            "final_url": str(r.url), "via": "http", "bytes": len(data)}


def main(ids: list[str]) -> int:
    sources = load_sources()
    log = load_log()
    with httpx.Client(headers={"User-Agent": UA}, follow_redirects=True, timeout=45.0) as client:
        for src in sources:
            if ids and src["id"] not in ids:
                continue
            res = fetch_one(src, client)
            log[src["id"]] = res
            status = "OK " if res["ok"] else "ERR"
            print(f"{status} {src['id']}: {res.get('http_status') or res.get('error') or ''} {res.get('bytes', '')}")
    LOG_PATH.write_text(json.dumps(log, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
