"""Object storage with HMAC-signed, expiring URLs.

Local filesystem backend (data/objects) because this machine has no Docker/MinIO; the interface matches what an
S3 presigned-URL backend provides (PUT with size/type limits, short-lived GET). Keys are namespaced by org.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from pathlib import Path
from typing import Any

from app.config.settings import get_settings


class SignatureError(Exception):
    pass


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def sign(claims: dict[str, Any], ttl_s: int) -> str:
    body = {**claims, "exp": int(time.time()) + ttl_s}
    raw = json.dumps(body, separators=(",", ":"), sort_keys=True).encode()
    sig = hmac.new(get_settings().signing_key(), raw, hashlib.sha256).digest()
    return f"{_b64(raw)}.{_b64(sig)}"


def verify(token: str, op: str) -> dict[str, Any]:
    try:
        raw_b64, sig_b64 = token.split(".", 1)
        raw = _unb64(raw_b64)
        sig = _unb64(sig_b64)
    except Exception as e:
        raise SignatureError("malformed token") from e
    good = hmac.new(get_settings().signing_key(), raw, hashlib.sha256).digest()
    if not hmac.compare_digest(sig, good):
        raise SignatureError("bad signature")
    claims: dict[str, Any] = json.loads(raw)
    if claims.get("op") != op:
        raise SignatureError("wrong operation")
    if int(claims.get("exp", 0)) < time.time():
        raise SignatureError("expired")
    return claims


def _path(key: str) -> Path:
    root = get_settings().storage_dir.resolve()
    p = (root / key).resolve()
    if root not in p.parents:
        raise SignatureError("invalid key")
    return p


def put_bytes(key: str, data: bytes) -> None:
    p = _path(key)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data)


def get_bytes(key: str) -> bytes:
    return _path(key).read_bytes()


def exists(key: str) -> bool:
    return _path(key).exists()


def upload_url(key: str, mime: str, max_bytes: int, ttl_s: int = 300) -> str:
    base = get_settings().public_api_base
    return f"{base}/v1/files/{sign({'op': 'put', 'key': key, 'mime': mime, 'max': max_bytes}, ttl_s)}"


def download_url(key: str, mime: str, filename: str, ttl_s: int = 60) -> str:
    base = get_settings().public_api_base
    return f"{base}/v1/files/{sign({'op': 'get', 'key': key, 'mime': mime, 'fn': filename}, ttl_s)}"
