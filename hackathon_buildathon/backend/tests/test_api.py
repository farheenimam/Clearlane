from __future__ import annotations

import io
import os
import uuid

import httpx
import pytest
from asgi_lifespan import LifespanManager
from PIL import Image

os.environ["EMBEDDED_WORKER"] = "false"


@pytest.fixture(scope="module")
async def app(db_ready):
    from app.config.settings import get_settings

    get_settings.cache_clear()
    from app.main import app as fastapi_app

    async with LifespanManager(fastapi_app):
        yield fastapi_app


def client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


async def signup(c: httpx.AsyncClient, role="importer") -> dict:
    r = await c.post("/v1/auth/register", json={"email": f"u{uuid.uuid4().hex[:10]}@example.com",
                                                "password": "correct-horse-battery", "org_name": "Org", "role": role})
    assert r.status_code == 201, r.text
    c.headers["X-CSRF-Token"] = c.cookies["csrf"]
    return r.json()


async def new_case(c) -> str:
    r = await c.post("/v1/cases", json={"title": "Kettles", "importer_name": "Indus Home Appliances",
                                        "importer_ntn": "1234567-8"})
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def test_auth_csrf_and_roles(app):
    async with client(app) as c:
        assert (await c.get("/v1/cases")).status_code == 401
        await signup(c)
        bad = await c.post("/v1/cases", json={"title": "x", "importer_name": "Indus", "importer_ntn": "12345"},
                           headers={"X-CSRF-Token": "wrong"})
        assert bad.status_code == 403
        assert (await c.get("/v1/auth/me")).json()["role"] == "importer"
        member = await c.post("/v1/org/members", json={"email": f"a{uuid.uuid4().hex[:8]}@example.com",
                                                        "password": "agent-password-123"})
        assert member.status_code == 201
    async with client(app) as agent:
        await signup(agent, role="clearing_agent")
        r = await agent.post("/v1/cases", json={"title": "x", "importer_name": "Indus", "importer_ntn": "12345"})
        assert r.status_code == 403


async def test_tenant_isolation(app):
    async with client(app) as a, client(app) as b:
        await signup(a)
        await signup(b)
        cid = await new_case(a)
        assert (await b.get(f"/v1/cases/{cid}")).status_code == 404
        assert (await b.get(f"/v1/cases/{cid}/findings")).status_code == 404
        assert all(x["id"] != cid for x in (await b.get("/v1/cases")).json()["items"])
        assert (await a.get(f"/v1/cases/{cid}")).status_code == 200


async def test_upload_flow_and_abuse(app):
    async with client(app) as c:
        await signup(c)
        cid = await new_case(c)
        img = io.BytesIO()
        Image.new("RGB", (200, 100), "white").save(img, format="PNG")
        data = img.getvalue()
        r = await c.post(f"/v1/cases/{cid}/documents/upload-url",
                         json={"filename": "inv.png", "mime": "image/png", "size_bytes": len(data),
                               "declared_type": "commercial_invoice"})
        assert r.status_code == 201, r.text
        up = r.json()
        assert (await c.put(up["url"], content=data + b"x" * 10)).status_code == 413  # bigger than declared
        assert (await c.put(up["url"], content=data)).status_code == 204
        assert (await c.put(up["url"][:-3] + "abc", content=data)).status_code == 403  # tampered signature
        fin = await c.post(f"/v1/cases/{cid}/documents/{up['document_id']}/finalize")
        assert fin.status_code == 202 and fin.json()["status"] == "received"
        # disguised file: claims PDF, content is text
        r2 = (await c.post(f"/v1/cases/{cid}/documents/upload-url",
                           json={"filename": "x.pdf", "mime": "application/pdf", "size_bytes": 26})).json()
        await c.put(r2["url"], content=b"<script>alert(1)</script>")
        assert (await c.post(f"/v1/cases/{cid}/documents/{r2['document_id']}/finalize")).status_code == 415
        too_big = await c.post(f"/v1/cases/{cid}/documents/upload-url",
                               json={"filename": "big.pdf", "mime": "application/pdf", "size_bytes": 99_000_000})
        assert too_big.status_code == 413
        events = (await c.get(f"/v1/cases/{cid}/audit")).json()
        assert any(e["action"] == "document.uploaded" for e in events)


async def test_misc_endpoints(app):
    async with client(app) as c:
        await signup(c)
        cid = await new_case(c)
        assert (await c.post(f"/v1/cases/{cid}/label-check")).status_code == 501
        rules = (await c.get("/v1/rules", params={"hs": "8516.7100"})).json()
        assert rules and rules[0]["status"] == "verified" and rules[0]["source"]["sha256"]
        o = await c.post("/v1/overrides", json={"target_type": "finding", "target_id": str(uuid.uuid4()),
                                                "to_value": "overridden", "reason": "short"})
        assert o.status_code == 422  # reason too short
        assert (await c.get("/v1/metrics/runs")).status_code == 200
        ct = await c.post("/v1/supplier-contacts", json={"name": "Ningbo Bright", "whatsapp": "+8613800000000"})
        assert ct.status_code == 201 and ct.json()["allowlisted"]
