"""Create demo accounts through the real API so every role can be tried. Safe to run again (existing items are kept).

  importer        full access: creates shipments, uploads documents, approves and sends supplier messages
  clearing agent  same organisation as the importer: reviews shipments and findings, cannot send supplier messages
  supplier        NOT a login. Suppliers never sign in; they are allowlisted contacts who receive the fix request.
                  This script adds one demo supplier contact so the "Supplier fix request" card can be tested.

Usage (servers running):  python scripts/seed_demo_users.py [--base http://127.0.0.1:3000]
"""
from __future__ import annotations

import argparse
import http.cookiejar
import json
import urllib.error
import urllib.request

ORG = "Indus Home Appliances"
IMPORTER = ("importer@clearlane.demo", "Demo@Clearlane1")
AGENT = ("agent@clearlane.demo", "Demo@Clearlane1")
SUPPLIER = {"name": "Ningbo Kettle Co (demo supplier)", "email": "supplier@ningbo-kettle.example", "whatsapp": "+8613800138000"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:3000")
    a = ap.parse_args()
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    def call(method: str, path: str, body: object = None, ok_conflict: bool = False):
        csrf = next((c.value for c in jar if c.name == "csrf"), "")
        req = urllib.request.Request(a.base + path, data=json.dumps(body).encode() if body is not None else None, method=method,
                                     headers={"Content-Type": "application/json", "X-CSRF-Token": csrf})
        try:
            with op.open(req, timeout=30) as r:
                txt = r.read()
                return json.loads(txt) if txt else None
        except urllib.error.HTTPError as e:
            if ok_conflict and e.code == 409:
                return "exists"
            raise SystemExit(f"{method} {path} -> {e.code} {e.read()[:300]!r}") from None
        except urllib.error.URLError as e:
            raise SystemExit(f"Cannot reach {a.base}: {e.reason}. Start the servers first (start.ps1).") from None

    state = call("POST", "/v1/auth/register", {"email": IMPORTER[0], "password": IMPORTER[1], "org_name": ORG, "role": "importer"}, ok_conflict=True)
    print("importer:", "already existed" if state == "exists" else "created")
    call("POST", "/v1/auth/login", {"email": IMPORTER[0], "password": IMPORTER[1]})

    state = call("POST", "/v1/org/members", {"email": AGENT[0], "password": AGENT[1], "role": "clearing_agent"}, ok_conflict=True)
    print("clearing agent:", "already existed" if state == "exists" else "created")

    have = call("GET", "/v1/supplier-contacts") or []
    if any(c.get("email") == SUPPLIER["email"] for c in have):
        print("supplier contact: already existed")
    else:
        call("POST", "/v1/supplier-contacts", SUPPLIER)
        print("supplier contact: created")

    print("\nSign in at", a.base + "/login")
    print(f"  importer        {IMPORTER[0]}   /   {IMPORTER[1]}")
    print(f"  clearing agent  {AGENT[0]}   /   {AGENT[1]}")
    print(f"  supplier        no login. Contact '{SUPPLIER['name']}' is allowlisted under Suppliers.")


if __name__ == "__main__":
    main()
