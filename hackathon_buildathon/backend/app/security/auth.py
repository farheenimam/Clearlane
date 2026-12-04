"""AuthN (argon2id + JWT in httpOnly cookie), CSRF double-submit, role checks, in-memory rate limiting."""
from __future__ import annotations

import secrets
import time
import uuid
from collections import defaultdict
from dataclasses import dataclass

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response

from app.config.settings import get_settings

ph = PasswordHasher()
SAFE = {"GET", "HEAD", "OPTIONS"}


@dataclass
class Principal:
    user_id: uuid.UUID
    org_id: uuid.UUID
    role: str
    email: str


def hash_pw(pw: str) -> str:
    return ph.hash(pw)


def check_pw(h: str, pw: str) -> bool:
    try:
        return ph.verify(h, pw)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def issue(resp: Response, p: Principal) -> None:
    s = get_settings()
    exp = int(time.time()) + s.session_ttl_minutes * 60
    tok = jwt.encode({"sub": str(p.user_id), "org": str(p.org_id), "role": p.role, "email": p.email, "exp": exp},
                     s.jwt_secret.get_secret_value(), algorithm="HS256")
    secure = s.is_prod_like
    resp.set_cookie("session", tok, httponly=True, samesite="lax", secure=secure, max_age=s.session_ttl_minutes * 60)
    resp.set_cookie("csrf", secrets.token_urlsafe(24), httponly=False, samesite="lax", secure=secure)


def clear(resp: Response) -> None:
    resp.delete_cookie("session")
    resp.delete_cookie("csrf")


def err(status: int, code: str, msg: str) -> HTTPException:
    return HTTPException(status, detail={"code": code, "message": msg})


def current(request: Request) -> Principal:
    tok = request.cookies.get("session")
    if not tok:
        raise err(401, "unauthenticated", "login required")
    try:
        c = jwt.decode(tok, get_settings().jwt_secret.get_secret_value(), algorithms=["HS256"])
    except jwt.PyJWTError as e:
        raise err(401, "unauthenticated", "invalid session") from e
    if request.method not in SAFE:
        hdr, ck = request.headers.get("x-csrf-token"), request.cookies.get("csrf")
        if not hdr or not ck or not secrets.compare_digest(hdr, ck):
            raise err(403, "csrf", "missing or invalid CSRF token")
    return Principal(uuid.UUID(c["sub"]), uuid.UUID(c["org"]), c["role"], c["email"])


def require(*roles: str):  # type: ignore[no-untyped-def]
    def dep(p: Principal = Depends(current)) -> Principal:
        if p.role not in roles:
            raise err(403, "forbidden", f"requires role: {', '.join(roles)}")
        return p
    return dep


_buckets: dict[tuple[str, str], list[float]] = defaultdict(lambda: [0.0, 0.0])


def rate_limit(bucket: str, per_minute: int):  # type: ignore[no-untyped-def]
    """Token bucket per client IP + bucket (single-process; documented limitation)."""
    def dep(request: Request) -> None:
        if get_settings().app_env == "loadtest":
            return
        ip = request.client.host if request.client else "?"
        tokens, last = _buckets[(ip, bucket)]
        now = time.monotonic()
        tokens = per_minute if last == 0 else min(per_minute, tokens + (now - last) * per_minute / 60)
        if tokens < 1:
            raise err(429, "rate_limited", "too many requests")
        _buckets[(ip, bucket)] = [tokens - 1, now]
    return dep
