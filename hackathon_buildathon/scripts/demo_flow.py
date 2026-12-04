"""Drive the real product through the web proxy: sign in, create a shipment, upload the SYNTHETIC demo documents,
wait for the real pipeline (Gemini), print findings + verdict. Creates real data via the real API; nothing mocked.

Usage: python scripts/demo_flow.py [--base http://127.0.0.1:3000] [--recheck]
"""
from __future__ import annotations

import argparse
import http.cookiejar
import json
import time
import urllib.request
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "synthetic" / "demo_kettles"
EMAIL, PW = "demo.importer@example.com", "demo-password-123"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:3000")
    ap.add_argument("--recheck", action="store_true", help="also upload the corrected packing list")
    a = ap.parse_args()
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    def call(method: str, path: str, body: object = None, raw: bytes | None = None, ctype: str = "application/json"):
        csrf = next((c.value for c in jar if c.name == "csrf"), "")
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        req = urllib.request.Request(a.base + path, data=data, method=method,
                                     headers={"Content-Type": ctype, "X-CSRF-Token": csrf})
        try:
            with op.open(req, timeout=60) as r:
                txt = r.read()
                return json.loads(txt) if txt else None
        except urllib.error.HTTPError as e:
            if path == "/v1/auth/register" and e.code == 409:
                return None
            raise SystemExit(f"{method} {path} -> {e.code} {e.read()[:300]!r}") from None

    call("POST", "/v1/auth/register", {"email": EMAIL, "password": PW, "org_name": "Indus Home Appliances", "role": "importer"})
    call("POST", "/v1/auth/login", {"email": EMAIL, "password": PW})
    case = call("POST", "/v1/cases", {"title": "Kettles · Ningbo → Karachi (synthetic demo)",
                                      "importer_name": "Indus Home Appliances (Pvt) Ltd", "importer_ntn": "1234567-8"})
    cid = case["id"]
    print("shipment", cid)

    def upload(name: str, declared: str, supersedes: str | None = None) -> str:
        f = DOCS / name
        u = call("POST", f"/v1/cases/{cid}/documents/upload-url", {"filename": name, "mime": "application/pdf",
                 "size_bytes": f.stat().st_size, "declared_type": declared, "supersedes_id": supersedes})
        call("PUT", u["url"], raw=f.read_bytes(), ctype="application/pdf")
        call("POST", f"/v1/cases/{cid}/documents/{u['document_id']}/finalize")
        return str(u["document_id"])

    ids = {t: upload(f"{t}.pdf", t) for t in ("commercial_invoice", "packing_list", "bill_of_lading")}

    def wait(runs: int) -> dict:
        for _ in range(120):
            d = call("GET", f"/v1/cases/{cid}")
            if len([r for r in d["runs"] if r["status"] == "succeeded"]) >= runs and d["status"] != "processing":
                return d
            time.sleep(3)
        raise SystemExit("timed out waiting for the pipeline")

    d = wait(1)
    print("verdict", d["status"], "| urdu by", d["verdict"]["model"] or "template")
    for f in d["findings"]:
        print(f"  {f['status']:<9} {f['tier']:<11} {f['rule_code']}")
    if a.recheck:
        upload("packing_list_corrected.pdf", "packing_list", ids["packing_list"])
        d = wait(2)
        print("after re-check:", d["status"], d["runs"][0]["diff"])
    print(f"open {a.base}/shipments/{cid}")


if __name__ == "__main__":
    main()
