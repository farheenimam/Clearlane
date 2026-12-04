"""Find out WHICH layer breaks signup/login: settings -> database -> API (:8000) -> web proxy (:3000).

Run with the backend's Python so asyncpg/SQLAlchemy are available, from the project folder:

    cd backend
    & "$HOME\\.venvs\\importcheck\\Scripts\\python.exe" ..\\scripts\\check_auth.py
    (use --no-web to skip the :3000 check, --api / --web to change the addresses)

Creates one throw-away account (check-<random>@example.com) when the API + web checks run.
"""
from __future__ import annotations

import argparse
import asyncio
import http.cookiejar
import json
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))


def show(ok: bool, name: str, detail: str = "") -> bool:
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f"  -> {detail}" if detail else ""))
    return ok


async def check_db() -> bool:
    from sqlalchemy import text
    from sqlalchemy.engine import make_url

    from app.config.settings import get_settings
    from app.db import database_url, system_session, tenant_session

    s = get_settings()
    u = make_url(database_url())
    pooled = "pooler" in (u.host or "")
    show(True, "settings loaded", f"APP_ENV={s.app_env}  db={u.host or 'embedded'}/{u.database}  pooler={pooled}")
    try:
        async with system_session() as sess:
            await sess.execute(text("SELECT 1"))
    except Exception as e:  # noqa: BLE001
        return show(False, "database connection", f"{type(e).__name__}: {str(e).splitlines()[0][:200]}")
    show(True, "database connection")
    try:
        async with system_session() as sess:
            n = (await sess.execute(text("SELECT count(*) FROM users"))).scalar()
        show(True, "tables exist (users)", f"{n} users")
    except Exception as e:  # noqa: BLE001
        return show(False, "tables exist (users)", f"{type(e).__name__} - run: python -m app.migrate")
    try:
        async with tenant_session("00000000-0000-0000-0000-000000000000") as sess:
            await sess.execute(text("SELECT 1"))
        return show(True, "tenant role switch (SET ROLE app_rls)")
    except Exception as e:  # noqa: BLE001
        return show(False, "tenant role switch (SET ROLE app_rls)", f"{type(e).__name__}: {str(e).splitlines()[0][:200]} - run: python -m app.migrate")


def http_json(opener: urllib.request.OpenerDirector, method: str, url: str, body: object | None = None) -> tuple[int, str]:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"} if body is not None else {})
    try:
        with opener.open(req, timeout=15) as r:
            return r.status, r.read().decode()[:300]
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]
    except Exception as e:  # noqa: BLE001
        return 0, f"{type(e).__name__}: {e}"


def check_http(api: str, web: str | None) -> bool:
    ok = True
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    code, body = http_json(op, "GET", f"{api}/readyz")
    ok &= show(code == 200, f"API {api}/readyz", f"{code} {body}")
    if code == 0:
        print("       The API is not running (or crashed at startup). Start it and read its console output:")
        print("       cd backend; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000")
        return False
    if web:
        email, pw = f"check-{secrets.token_hex(4)}@example.com", secrets.token_urlsafe(16)
        code, body = http_json(op, "POST", f"{web}/v1/auth/register", {"email": email, "password": pw, "org_name": "Check Co", "role": "importer"})
        ok &= show(code == 201, f"signup via web proxy {web}/v1/auth/register", f"{code} {body[:120]}")
        code, body = http_json(op, "POST", f"{web}/v1/auth/login", {"email": email, "password": pw})
        ok &= show(code == 200, f"login via web proxy {web}/v1/auth/login", f"{code} {body[:120]}")
        if code == 0 or code >= 500:
            print("       Web proxy cannot reach the API: is `npm start` / `npm run dev` running, and is API_ORIGIN (if set) correct?")
    return ok


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://127.0.0.1:8000")
    ap.add_argument("--web", default="http://127.0.0.1:3000")
    ap.add_argument("--no-web", action="store_true")
    a = ap.parse_args()
    db_ok = asyncio.run(check_db())
    http_ok = check_http(a.api, None if a.no_web else a.web)
    print("\nAll checks passed." if db_ok and http_ok else "\nSome checks failed - fix the first FAIL above, then re-run.")
    sys.exit(0 if db_ok and http_ok else 1)


if __name__ == "__main__":
    main()