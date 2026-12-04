"""HTTP API (contract: api/openapi.yaml). Tenant data is read via tenant_session (Postgres RLS + org filters)."""
from __future__ import annotations

import asyncio
import hashlib
import json
import smtplib
import urllib.parse
import uuid
from datetime import UTC, datetime
from email.message import EmailMessage
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import HTMLResponse, StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select, update

from app import audit, storage
from app.agents.checklist import render_html
from app.agents.preprocess import sniff_mime
from app.agents.supplier import draft_message, supplier_fixable
from app.config.settings import get_settings
from app.db import system_session, tenant_session
from app.llm.factory import get_provider
from app.models import (
    AuditLog,
    Case,
    Checklist,
    Document,
    Event,
    Extraction,
    Finding,
    LLMCall,
    Membership,
    Org,
    Override,
    Rule,
    Run,
    Source,
    SupplierContact,
    SupplierMessage,
    User,
    Verdict,
)
from app.pipeline.queue import enqueue
from app.security.auth import Principal, check_pw, clear, current, err, hash_pw, issue, rate_limit, require

r = APIRouter(prefix="/v1")
ANY_ROLE = Depends(require("importer", "clearing_agent"))
IMPORTER = Depends(require("importer"))
ALLOWED_MIME = {"application/pdf", "image/jpeg", "image/png", "image/webp"}


# ------------------------------------------------------------------ schemas
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    org_name: str = Field(min_length=2, max_length=120)
    role: Literal["importer", "clearing_agent"]


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)


class MemberIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Literal["importer", "clearing_agent"] = "clearing_agent"


class CaseIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    importer_name: str = Field(min_length=2, max_length=200)
    importer_ntn: str = Field(pattern=r"^[0-9A-Za-z-]{5,20}$")


class UploadIn(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    mime: Literal["application/pdf", "image/jpeg", "image/png", "image/webp"]
    size_bytes: int = Field(ge=1)
    declared_type: Literal["commercial_invoice", "packing_list", "bill_of_lading", "certificate", "unknown"] | None = None
    supersedes_id: uuid.UUID | None = None


class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    email: EmailStr | None = None
    whatsapp: str | None = Field(default=None, pattern=r"^\+[1-9][0-9]{7,14}$")


class MessageIn(BaseModel):
    language: Literal["en", "zh"]
    recipient_id: uuid.UUID
    finding_ids: list[uuid.UUID] | None = None


class OverrideIn(BaseModel):
    target_type: Literal["finding", "verdict"]
    target_id: uuid.UUID
    to_value: str = Field(max_length=20)
    reason: str = Field(min_length=10, max_length=1000)


# ------------------------------------------------------------------ helpers
def me_out(p: Principal, org_name: str) -> dict[str, Any]:
    return {"id": str(p.user_id), "email": p.email, "org_id": str(p.org_id), "org_name": org_name, "role": p.role}


async def get_case(s: Any, p: Principal, case_id: uuid.UUID) -> Case:
    c = (await s.execute(select(Case).where(Case.id == case_id, Case.org_id == p.org_id))).scalar_one_or_none()
    if c is None:
        raise err(404, "not_found", "case not found")
    return c


def case_out(c: Case, counts: dict[str, int] | None = None) -> dict[str, Any]:
    return {"id": str(c.id), "title": c.title, "importer_name": c.importer_name, "importer_ntn": c.importer_ntn,
            "status": c.status, "created_at": c.created_at.isoformat(), "counts": counts or {}}


def doc_out(d: Document, ex: Extraction | None, low: float) -> dict[str, Any]:
    fields: dict[str, Any] = {}
    if ex:
        for k, v in ex.fields.items():
            if isinstance(v, dict) and "confidence" in v:
                val = v.get("value") if "value" in v else ", ".join(v.get("values") or []) or None
                fields[k] = {"value": val, "unit": None, "confidence": v["confidence"], "page": v.get("page"),
                             "bbox": v.get("bbox"), "raw_text": None, "low_confidence": v["confidence"] < low}
    return {"id": str(d.id), "case_id": str(d.case_id), "filename": d.filename, "doc_type": d.doc_type,
            "language": d.language, "version": d.version, "supersedes_id": str(d.supersedes_id) if d.supersedes_id
            else None, "superseded": d.superseded, "status": d.status, "quality": d.quality, "fields": fields,
            "line_items": (ex.fields.get("line_items") if ex else []) or [],
            "suspicious_instructions": [h["excerpt"] for h in (ex.suspicious_instructions if ex else [])],
            "created_at": d.created_at.isoformat()}


def finding_out(f: Finding) -> dict[str, Any]:
    return {"id": str(f.id), "tier": f.tier, "severity": f.severity, "rule_code": f.rule_code, "field": f.field,
            "title": f.title, "values": f.values, "suggested_fix": f.suggested_fix, "status": f.status,
            "needs_human_review": f.needs_human_review, "cannot_confirm": f.cannot_confirm, "citations": f.citations}


def verdict_out(v: Verdict, lang: str) -> dict[str, Any]:
    return {"id": str(v.id), "outcome": v.outcome, "overridden_outcome": v.overridden_outcome, "lang": lang,
            "text": v.text_ur if lang == "ur" else v.text_en, "text_ur": v.text_ur, "text_en": v.text_en,
            "value_diff_ok": v.value_diff_ok, "fallback_template_used": v.fallback_template_used, "model": v.model,
            "finding_ids": v.finding_ids, "created_at": v.created_at.isoformat()}


def contact_out(c: SupplierContact) -> dict[str, Any]:
    return {"id": str(c.id), "name": c.name, "email": c.email, "whatsapp": c.whatsapp, "allowlisted": c.allowlisted}


def msg_out(m: SupplierMessage, c: SupplierContact) -> dict[str, Any]:
    wa = None
    if c.whatsapp and m.status in ("approved", "sent", "handed_off"):
        wa = f"https://wa.me/{c.whatsapp.lstrip('+')}?text={urllib.parse.quote(m.body[:3500])}"
    return {"id": str(m.id), "language": m.language, "body": m.body, "status": m.status,
            "value_diff_ok": m.value_diff_ok, "fallback_template_used": m.fallback_template_used,
            "recipient": contact_out(c), "whatsapp_link": wa, "finding_ids": m.finding_ids,
            "approved_at": m.approved_at.isoformat() if m.approved_at else None,
            "sent_at": m.sent_at.isoformat() if m.sent_at else None}


async def latest_verdict(s: Any, case_id: uuid.UUID) -> Verdict | None:
    return (await s.execute(select(Verdict).where(Verdict.case_id == case_id)
                            .order_by(Verdict.created_at.desc()).limit(1))).scalar_one_or_none()


# ------------------------------------------------------------------ auth
@r.post("/auth/register", status_code=201, dependencies=[Depends(rate_limit("auth", 10))])
async def register(body: RegisterIn, resp: Response) -> dict[str, Any]:
    async with system_session() as s, s.begin():
        if (await s.execute(select(User).where(User.email == body.email.lower()))).scalar_one_or_none():
            raise err(409, "conflict", "email already registered")
        org = Org(name=body.org_name)
        u = User(email=body.email.lower(), password_hash=hash_pw(body.password))
        s.add_all([org, u])
        await s.flush()
        s.add(Membership(user_id=u.id, org_id=org.id, role=body.role))
        p = Principal(u.id, org.id, body.role, u.email)
        await audit.append(s, org_id=org.id, action="auth.registered", target_type="user", target_id=str(u.id),
                           payload={"role": body.role}, actor_id=u.id, actor_email=u.email)
    issue(resp, p)
    return me_out(p, org.name)


@r.post("/auth/login", dependencies=[Depends(rate_limit("auth", 10))])
async def login(body: LoginIn, resp: Response) -> dict[str, Any]:
    async with system_session() as s:
        row = (await s.execute(select(User, Membership, Org).join(Membership, Membership.user_id == User.id)
                               .join(Org, Org.id == Membership.org_id)
                               .where(User.email == body.email.lower()))).first()
    if row is None or not check_pw(row[0].password_hash, body.password):
        raise err(401, "unauthenticated", "invalid email or password")
    u, m, org = row
    p = Principal(u.id, org.id, m.role, u.email)
    issue(resp, p)
    return me_out(p, org.name)


@r.post("/auth/logout", status_code=204)
async def logout(resp: Response) -> Response:
    clear(resp)
    resp.status_code = 204
    return resp


@r.get("/auth/me")
async def me(p: Principal = Depends(current)) -> dict[str, Any]:
    async with system_session() as s:
        org = await s.get(Org, p.org_id)
    return me_out(p, org.name if org else "")


@r.post("/org/members", status_code=201)
async def add_member(body: MemberIn, p: Principal = IMPORTER) -> dict[str, Any]:
    """Importer adds a clearing agent (or another importer) to their organisation."""
    async with system_session() as s, s.begin():
        if (await s.execute(select(User).where(User.email == body.email.lower()))).scalar_one_or_none():
            raise err(409, "conflict", "email already registered")
        u = User(email=body.email.lower(), password_hash=hash_pw(body.password))
        s.add(u)
        await s.flush()
        s.add(Membership(user_id=u.id, org_id=p.org_id, role=body.role))
        await audit.append(s, org_id=p.org_id, action="org.member_added", target_type="user", target_id=str(u.id),
                           payload={"role": body.role}, actor_id=p.user_id, actor_email=p.email)
    return {"id": str(u.id), "email": u.email, "role": body.role}


# ------------------------------------------------------------------ cases
@r.get("/cases")
async def list_cases(limit: int = Query(20, ge=1, le=100), cursor: str | None = None,
                     p: Principal = ANY_ROLE) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        q = select(Case).where(Case.org_id == p.org_id).order_by(Case.created_at.desc()).limit(limit + 1)
        if cursor:
            q = q.where(Case.created_at < datetime.fromisoformat(cursor))
        cases = list((await s.execute(q)).scalars())
        ids = [c.id for c in cases]
        cnt = (await s.execute(select(Finding.case_id, Finding.tier, func.count()).where(
            Finding.case_id.in_(ids), Finding.status.in_(["open", "reopened"])).group_by(Finding.case_id, Finding.tier)
        )).all() if ids else []
    counts: dict[uuid.UUID, dict[str, int]] = {}
    for cid, tier, n in cnt:
        counts.setdefault(cid, {})[tier] = n
    nxt = cases[limit - 1].created_at.isoformat() if len(cases) > limit else None
    return {"items": [case_out(c, counts.get(c.id)) for c in cases[:limit]], "next_cursor": nxt}


@r.post("/cases", status_code=201)
async def create_case(body: CaseIn, p: Principal = IMPORTER) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        c = Case(org_id=p.org_id, title=body.title, importer_name=body.importer_name, importer_ntn=body.importer_ntn,
                 created_by=p.user_id)
        s.add(c)
        await s.flush()
        await audit.append(s, org_id=p.org_id, case_id=c.id, action="case.created", target_type="case",
                           target_id=str(c.id), payload={"title": c.title}, actor_id=p.user_id, actor_email=p.email)
        await s.refresh(c)
    return case_out(c)


@r.get("/cases/{case_id}")
async def case_detail(case_id: uuid.UUID, p: Principal = ANY_ROLE) -> dict[str, Any]:
    low = get_settings().low_confidence_threshold
    async with tenant_session(str(p.org_id)) as s:
        c = await get_case(s, p, case_id)
        docs = (await s.execute(select(Document, Extraction).outerjoin(Extraction, Extraction.document_id == Document.id)
                                .where(Document.case_id == case_id).order_by(Document.created_at))).all()
        fs = (await s.execute(select(Finding).where(Finding.case_id == case_id))).scalars().all()
        runs = (await s.execute(select(Run).where(Run.case_id == case_id).order_by(Run.started_at.desc()))).scalars().all()
        v = await latest_verdict(s, case_id)
    out = case_out(c)
    out.update({
        "documents": [doc_out(d, ex, low) for d, ex in docs],
        "findings": [finding_out(f) for f in fs],
        "verdict": verdict_out(v, "ur") if v else None,
        "runs": [{"id": str(x.id), "trigger": x.trigger, "status": x.status, "started_at": x.started_at.isoformat(),
                  "finished_at": x.finished_at.isoformat() if x.finished_at else None, "diff": x.diff} for x in runs],
    })
    return out


@r.get("/documents")
async def list_documents(limit: int = Query(100, ge=1, le=200), p: Principal = ANY_ROLE) -> dict[str, Any]:
    """All documents of the org in one query (the Documents page used to make 1 + 20 requests)."""
    low = get_settings().low_confidence_threshold
    async with tenant_session(str(p.org_id)) as s:
        rows = (await s.execute(
            select(Document, Extraction, Case.title)
            .join(Case, Case.id == Document.case_id)
            .outerjoin(Extraction, Extraction.document_id == Document.id)
            .where(Case.org_id == p.org_id).order_by(Document.created_at.desc()).limit(limit))).all()
    items = []
    for d, ex, title in rows:
        o = doc_out(d, ex, low)
        o.pop("line_items", None)
        o["case_title"] = title
        items.append(o)
    return {"items": items}


@r.get("/cases/{case_id}/events")
async def case_events(case_id: uuid.UUID, request: Request, p: Principal = ANY_ROLE) -> StreamingResponse:
    async with tenant_session(str(p.org_id)) as s:
        await get_case(s, p, case_id)
    last = int(request.headers.get("last-event-id") or 0)

    async def gen():  # type: ignore[no-untyped-def]
        nonlocal last
        idle = 0
        while idle < 1200 and not await request.is_disconnected():  # ~6 min max per connection
            async with tenant_session(str(p.org_id)) as s:
                rows = (await s.execute(select(Event).where(Event.case_id == case_id, Event.id > last)
                                        .order_by(Event.id).limit(100))).scalars().all()
            for e in rows:
                last = e.id
                yield f"id: {e.id}\ndata: {json.dumps(e.payload)}\n\n"
            idle = 0 if rows else idle + 1
            if not rows and idle % 50 == 0:
                yield ": keep-alive\n\n"
            await asyncio.sleep(0.3)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@r.get("/events")
async def org_events(request: Request, p: Principal = ANY_ROLE) -> StreamingResponse:
    """One stream for the whole organisation. The dashboard uses it to learn that cached lists are stale,
    so pages refetch only when something happened. A new connection starts from 'now' (no history replay)."""
    header = request.headers.get("last-event-id")
    async with tenant_session(str(p.org_id)) as s:
        newest = (await s.execute(select(func.coalesce(func.max(Event.id), 0)).where(Event.org_id == p.org_id))).scalar_one()
    last = int(header) if header and header.isdigit() else int(newest)

    async def gen():  # type: ignore[no-untyped-def]
        nonlocal last
        idle = 0
        yield "retry: 3000\n\n"
        while idle < 600 and not await request.is_disconnected():  # ~10 min per connection; the browser reconnects
            async with tenant_session(str(p.org_id)) as s:
                rows = (await s.execute(select(Event).where(Event.org_id == p.org_id, Event.id > last)
                                        .order_by(Event.id).limit(200))).scalars().all()
            for e in rows:
                last = e.id
                body = {"case_id": str(e.case_id), "stage": e.payload.get("stage"), "state": e.payload.get("state")}
                yield f"id: {e.id}\ndata: {json.dumps(body)}\n\n"
            idle = 0 if rows else idle + 1
            if not rows and idle % 15 == 0:
                yield ": keep-alive\n\n"
            await asyncio.sleep(1.0)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ------------------------------------------------------------------ documents
@r.post("/cases/{case_id}/documents/upload-url", status_code=201, dependencies=[Depends(rate_limit("upload", 60))])
async def upload_url(case_id: uuid.UUID, body: UploadIn, p: Principal = IMPORTER) -> dict[str, Any]:
    st = get_settings()
    if body.size_bytes > st.max_upload_bytes:
        raise err(413, "too_large", f"max {st.max_upload_bytes} bytes")
    async with tenant_session(str(p.org_id)) as s:
        await get_case(s, p, case_id)
        version, declared = 1, body.declared_type
        if body.supersedes_id:
            old = (await s.execute(select(Document).where(Document.id == body.supersedes_id,
                                                          Document.case_id == case_id))).scalar_one_or_none()
            if old is None:
                raise err(404, "not_found", "superseded document not found")
            version, declared = old.version + 1, declared or old.doc_type
        d = Document(org_id=p.org_id, case_id=case_id, filename=body.filename, declared_type=declared,
                     storage_key=f"{p.org_id}/{case_id}/{uuid.uuid4()}", mime=body.mime, size_bytes=body.size_bytes,
                     uploaded_by=p.user_id, version=version, supersedes_id=body.supersedes_id, status="uploaded")
        s.add(d)
        await s.flush()
        did, key = d.id, d.storage_key
    exp = datetime.fromtimestamp(datetime.now(UTC).timestamp() + 300, UTC)
    return {"document_id": str(did), "url": storage.upload_url(key, body.mime, body.size_bytes),
            "headers": {"Content-Type": body.mime}, "expires_at": exp.isoformat()}


@r.put("/files/{token}", status_code=204)
async def put_file(token: str, request: Request) -> Response:
    try:
        c = storage.verify(token, "put")
    except storage.SignatureError as e:
        raise err(403, "forbidden", str(e)) from e
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > int(c["max"]):
            raise err(413, "too_large", "body exceeds the size declared for this upload")
    storage.put_bytes(c["key"], bytes(data))
    return Response(status_code=204)


@r.get("/files/{token}")
async def get_file(token: str) -> Response:
    try:
        c = storage.verify(token, "get")
    except storage.SignatureError as e:
        raise err(403, "forbidden", str(e)) from e
    fn = urllib.parse.quote(c.get("fn", "document"))
    return Response(storage.get_bytes(c["key"]), media_type=c["mime"],
                    headers={"Content-Disposition": f"inline; filename*=UTF-8''{fn}",
                             "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=60"})


@r.post("/cases/{case_id}/documents/{doc_id}/finalize", status_code=202)
async def finalize(case_id: uuid.UUID, doc_id: uuid.UUID, p: Principal = IMPORTER) -> dict[str, Any]:
    low = get_settings().low_confidence_threshold
    async with tenant_session(str(p.org_id)) as s:
        await get_case(s, p, case_id)
        d = (await s.execute(select(Document).where(Document.id == doc_id, Document.case_id == case_id))).scalar_one_or_none()
        if d is None:
            raise err(404, "not_found", "document not found")
        if d.status != "uploaded":
            return doc_out(d, None, low)  # idempotent
        if not storage.exists(d.storage_key):
            raise err(422, "validation_error", "file not uploaded yet")
        data = storage.get_bytes(d.storage_key)
        mime = sniff_mime(data)
        if mime is None or mime not in ALLOWED_MIME:
            d.status, d.error = "rejected", "unsupported file content"
            raise err(415, "unsupported_type", "file content is not PDF/JPEG/PNG/WEBP")
        d.mime, d.size_bytes, d.sha256, d.status = mime, len(data), hashlib.sha256(data).hexdigest(), "received"
        if d.supersedes_id:
            await s.execute(update(Document).where(Document.id == d.supersedes_id).values(superseded=True))
        await audit.append(s, org_id=p.org_id, case_id=case_id, action="document.uploaded", target_type="document",
                           target_id=str(d.id), payload={"sha256": d.sha256, "version": d.version,
                                                          "supersedes_id": str(d.supersedes_id) if d.supersedes_id
                                                          else None}, actor_id=p.user_id, actor_email=p.email)
        s.add(Event(org_id=p.org_id, case_id=case_id, payload={
            "case_id": str(case_id), "stage": "upload", "state": "received", "document_id": str(d.id),
            "message": d.filename, "run_id": None, "at": datetime.now(UTC).isoformat()}))
        await s.execute(update(Case).where(Case.id == case_id).values(status="processing"))
        out = doc_out(d, None, low)
    async with system_session() as s, s.begin():
        await enqueue(s, "process_document", {"document_id": str(doc_id)}, f"doc:{doc_id}")
    return out


@r.get("/cases/{case_id}/documents/{doc_id}/file")
async def file_link(case_id: uuid.UUID, doc_id: uuid.UUID, p: Principal = ANY_ROLE) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        d = (await s.execute(select(Document).where(Document.id == doc_id, Document.case_id == case_id))).scalar_one_or_none()
    if d is None:
        raise err(404, "not_found", "document not found")
    exp = datetime.fromtimestamp(datetime.now(UTC).timestamp() + 60, UTC)
    return {"url": storage.download_url(d.storage_key, d.mime, d.filename), "expires_at": exp.isoformat()}


@r.post("/cases/{case_id}/recheck", status_code=202)
async def recheck(case_id: uuid.UUID, p: Principal = IMPORTER) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        await get_case(s, p, case_id)
    async with system_session() as s, s.begin():
        await enqueue(s, "analyze_case", {"case_id": str(case_id), "trigger": "recheck"},
                      f"analyze:{case_id}:manual:{uuid.uuid4()}")
    return {"id": None, "trigger": "recheck", "status": "queued", "started_at": datetime.now(UTC).isoformat()}


# ------------------------------------------------------------------ findings & verdict
@r.get("/cases/{case_id}/findings")
async def findings(case_id: uuid.UUID, tier: str | None = None, status: str | None = None,
                   p: Principal = ANY_ROLE) -> list[dict[str, Any]]:
    async with tenant_session(str(p.org_id)) as s:
        await get_case(s, p, case_id)
        q = select(Finding).where(Finding.case_id == case_id)
        if tier:
            q = q.where(Finding.tier == tier)
        if status:
            q = q.where(Finding.status == status)
        return [finding_out(f) for f in (await s.execute(q)).scalars()]


@r.get("/cases/{case_id}/verdict")
async def verdict(case_id: uuid.UUID, lang: Literal["ur", "en"] = "ur", p: Principal = ANY_ROLE) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        await get_case(s, p, case_id)
        v = await latest_verdict(s, case_id)
    if v is None:
        raise err(404, "not_found", "no verdict yet")
    return verdict_out(v, lang)


# ------------------------------------------------------------------ supplier
@r.get("/supplier-contacts")
async def contacts(p: Principal = ANY_ROLE) -> list[dict[str, Any]]:
    async with tenant_session(str(p.org_id)) as s:
        rows = (await s.execute(select(SupplierContact).where(SupplierContact.org_id == p.org_id))).scalars()
        return [contact_out(c) for c in rows]


@r.post("/supplier-contacts", status_code=201)
async def add_contact(body: ContactIn, p: Principal = IMPORTER) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        c = SupplierContact(org_id=p.org_id, name=body.name, email=body.email, whatsapp=body.whatsapp, allowlisted=True)
        s.add(c)
        await s.flush()
        await audit.append(s, org_id=p.org_id, action="supplier_contact.allowlisted", target_type="supplier_contact",
                           target_id=str(c.id), payload={"name": c.name}, actor_id=p.user_id, actor_email=p.email)
        return contact_out(c)


@r.get("/cases/{case_id}/supplier-messages")
async def list_messages(case_id: uuid.UUID, p: Principal = ANY_ROLE) -> list[dict[str, Any]]:
    async with tenant_session(str(p.org_id)) as s:
        await get_case(s, p, case_id)
        rows = (await s.execute(select(SupplierMessage, SupplierContact).join(
            SupplierContact, SupplierContact.id == SupplierMessage.recipient_id).where(
            SupplierMessage.case_id == case_id).order_by(SupplierMessage.created_at.desc()))).all()
        return [msg_out(m, c) for m, c in rows]


@r.post("/cases/{case_id}/supplier-messages", status_code=201, dependencies=[Depends(rate_limit("llm", 20))])
async def create_message(case_id: uuid.UUID, body: MessageIn, p: Principal = IMPORTER) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        c = await get_case(s, p, case_id)
        contact = (await s.execute(select(SupplierContact).where(SupplierContact.id == body.recipient_id,
                                                                 SupplierContact.org_id == p.org_id))).scalar_one_or_none()
        if contact is None:
            raise err(404, "not_found", "recipient not found")
        q = select(Finding).where(Finding.case_id == case_id)
        if body.finding_ids:
            q = q.where(Finding.id.in_(body.finding_ids))
        fs = [finding_out(f) for f in (await s.execute(q)).scalars()]
        importer, supplier_name = c.importer_name, contact.name
    chosen = [f for f in fs if supplier_fixable(f)]
    if not chosen:
        raise err(409, "nothing_to_send", "no open document issues the supplier can fix")
    from app.pipeline.orchestrator import recorder_for

    d = await draft_message(get_provider(), body.language, importer, supplier_name, chosen,
                            recorder_for(p.org_id, case_id))
    async with tenant_session(str(p.org_id)) as s:
        m = SupplierMessage(org_id=p.org_id, case_id=case_id, language=body.language, body=d.body,
                            finding_ids=[f["id"] for f in chosen], recipient_id=contact.id, status="draft",
                            value_diff_ok=d.value_diff_ok, fallback_template_used=d.fallback_template_used)
        s.add(m)
        await s.flush()
        await audit.append(s, org_id=p.org_id, case_id=case_id, action="supplier_message.drafted",
                           target_type="supplier_message", target_id=str(m.id),
                           payload={"language": m.language, "findings": len(chosen)}, actor_id=p.user_id,
                           actor_email=p.email)
        contact = await s.get(SupplierContact, contact.id)
        return msg_out(m, contact)  # type: ignore[arg-type]


async def _msg(s: Any, p: Principal, case_id: uuid.UUID, mid: uuid.UUID) -> tuple[SupplierMessage, SupplierContact]:
    row = (await s.execute(select(SupplierMessage, SupplierContact).join(
        SupplierContact, SupplierContact.id == SupplierMessage.recipient_id).where(
        SupplierMessage.id == mid, SupplierMessage.case_id == case_id, SupplierMessage.org_id == p.org_id))).first()
    if row is None:
        raise err(404, "not_found", "message not found")
    return row[0], row[1]


@r.post("/cases/{case_id}/supplier-messages/{mid}/approve")
async def approve(case_id: uuid.UUID, mid: uuid.UUID, p: Principal = IMPORTER) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        m, c = await _msg(s, p, case_id, mid)
        if m.status != "draft":
            raise err(409, "conflict", f"message is {m.status}")
        if not m.value_diff_ok:
            raise err(409, "conflict", "message failed the value check")
        m.status, m.approved_by, m.approved_at = "approved", p.user_id, datetime.now(UTC)
        await audit.append(s, org_id=p.org_id, case_id=case_id, action="supplier_message.approved",
                           target_type="supplier_message", target_id=str(m.id), payload={}, actor_id=p.user_id,
                           actor_email=p.email)
        return msg_out(m, c)


def _smtp_send(to: str, subject: str, body: str) -> None:
    st = get_settings()
    em = EmailMessage()
    em["From"], em["To"], em["Subject"] = st.smtp_from or st.smtp_user or "", to, subject
    em.set_content(body)
    with smtplib.SMTP(st.smtp_host or "", st.smtp_port, timeout=20) as sm:
        sm.starttls()
        if st.smtp_user and st.smtp_password:
            sm.login(st.smtp_user, st.smtp_password.get_secret_value())
        sm.send_message(em)


@r.post("/cases/{case_id}/supplier-messages/{mid}/send", dependencies=[Depends(rate_limit("send", 10))])
async def send(case_id: uuid.UUID, mid: uuid.UUID, p: Principal = IMPORTER) -> dict[str, Any]:
    st = get_settings()
    async with tenant_session(str(p.org_id)) as s:
        m, c = await _msg(s, p, case_id, mid)
        if m.status != "approved":
            raise err(409, "not_approved", "the importer must approve the message first")
        if not c.allowlisted:
            raise err(409, "not_allowlisted", "recipient is not allowlisted")
        channel = "handoff"
        if st.smtp_host and c.email:
            await asyncio.to_thread(_smtp_send, c.email, "Document corrections requested", m.body)
            m.status, channel = "sent", "email"
        else:
            m.status = "handed_off"  # copy text / WhatsApp link shown to the importer; nothing auto-sent
        m.sent_at = datetime.now(UTC)
        await audit.append(s, org_id=p.org_id, case_id=case_id, action="supplier_message.sent",
                           target_type="supplier_message", target_id=str(m.id),
                           payload={"channel": channel, "recipient_id": str(c.id)}, actor_id=p.user_id,
                           actor_email=p.email)
        return msg_out(m, c)


# ------------------------------------------------------------------ checklist, overrides, label
@r.get("/cases/{case_id}/checklist", response_model=None)
async def checklist(case_id: uuid.UUID, format: Literal["json", "html"] = "json",
                    p: Principal = ANY_ROLE) -> dict[str, Any] | HTMLResponse:
    async with tenant_session(str(p.org_id)) as s:
        c = await get_case(s, p, case_id)
        cl = (await s.execute(select(Checklist).where(Checklist.case_id == case_id)
                              .order_by(Checklist.created_at.desc()).limit(1))).scalar_one_or_none()
    if cl is None:
        raise err(404, "not_found", "no checklist yet")
    if format == "html":
        return HTMLResponse(render_html(cl.payload, case_out(c)),
                            headers={"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"})
    return cl.payload


@r.post("/overrides", status_code=201)
async def override(body: OverrideIn, p: Principal = ANY_ROLE) -> dict[str, Any]:
    async with tenant_session(str(p.org_id)) as s:
        if body.target_type == "finding":
            if body.to_value not in ("overridden", "open"):
                raise err(422, "validation_error", "finding to_value must be overridden or open")
            t = (await s.execute(select(Finding).where(Finding.id == body.target_id,
                                                       Finding.org_id == p.org_id))).scalar_one_or_none()
            if t is None:
                raise err(404, "not_found", "finding not found")
            frm, t.status, case_id = t.status, body.to_value, t.case_id
        else:
            if body.to_value not in ("clear", "fix_first", "hold_risk"):
                raise err(422, "validation_error", "verdict to_value must be clear, fix_first or hold_risk")
            v = (await s.execute(select(Verdict).where(Verdict.id == body.target_id,
                                                       Verdict.org_id == p.org_id))).scalar_one_or_none()
            if v is None:
                raise err(404, "not_found", "verdict not found")
            frm, v.overridden_outcome, case_id = v.overridden_outcome or v.outcome, body.to_value, v.case_id
            await s.execute(update(Case).where(Case.id == case_id).values(status=body.to_value))
        o = Override(org_id=p.org_id, case_id=case_id, target_type=body.target_type, target_id=body.target_id,
                     from_value=frm, to_value=body.to_value, reason=body.reason, user_id=p.user_id)
        s.add(o)
        await s.flush()
        await audit.append(s, org_id=p.org_id, case_id=case_id, action="override.created", target_type=body.target_type,
                           target_id=str(body.target_id), payload={"from": frm, "to": body.to_value,
                                                                   "reason": body.reason},
                           actor_id=p.user_id, actor_email=p.email)
        out = {"id": str(o.id), "target_type": o.target_type, "target_id": str(o.target_id), "from_value": frm,
               "to_value": o.to_value, "reason": o.reason, "user_email": p.email,
               "created_at": datetime.now(UTC).isoformat()}
    if body.target_type == "finding":  # verdict + checklist follow the human decision (no re-extraction)
        async with system_session() as s, s.begin():
            await enqueue(s, "analyze_case", {"case_id": str(case_id), "trigger": "override"},
                          f"analyze:{case_id}:override:{o.id}")
    return out


@r.post("/cases/{case_id}/label-check", status_code=501)
async def label_check(case_id: uuid.UUID, p: Principal = ANY_ROLE) -> dict[str, Any]:
    raise err(501, "not_implemented", "Label/pack artwork check is a later phase; no labelling rules verified yet.")


# ------------------------------------------------------------------ rules, audit, metrics
@r.get("/rules")
async def rules(hs: str | None = Query(None, pattern=r"^[0-9.]{2,12}$"), p: Principal = ANY_ROLE) -> list[dict[str, Any]]:
    async with system_session() as s:
        rows = list((await s.execute(select(Rule).order_by(Rule.agency, Rule.id))).scalars())
        srcs = {x.id: x for x in (await s.execute(select(Source))).scalars()}
    if hs:
        digits = hs.replace(".", "")
        rows = [x for x in rows if any(pf.startswith(digits[:6]) for pf in x.hs_prefixes)]
    return [{"id": x.id, "agency": x.agency, "product_label": x.product_label, "hs_prefixes": x.hs_prefixes,
             "standard_ref": x.standard_ref, "requirement": x.requirement, "required_document": x.required_document,
             "status": x.status, "reviewed_by": x.reviewed_by, "citations": x.citations,
             "source": _src(srcs.get(x.citations[0]["source_id"])) if x.citations else None} for x in rows]


def _src(x: Source | None) -> dict[str, Any] | None:
    if x is None:
        return None
    return {"id": x.id, "url": x.url, "title": x.title, "number": x.number, "issuer": x.issuer,
            "effective_date": x.effective_date.isoformat() if x.effective_date else None,
            "superseded_by": x.superseded_by, "fetched_at": x.fetched_at.isoformat(), "sha256": x.sha256,
            "status": x.status}


@r.get("/sources/{source_id}")
async def source(source_id: str, p: Principal = ANY_ROLE) -> dict[str, Any]:
    async with system_session() as s:
        out = _src(await s.get(Source, source_id))
    if out is None:
        raise err(404, "not_found", "source not found")
    return out


@r.get("/cases/{case_id}/audit")
async def audit_log(case_id: uuid.UUID, p: Principal = ANY_ROLE) -> list[dict[str, Any]]:
    async with tenant_session(str(p.org_id)) as s:
        await get_case(s, p, case_id)
        rows = (await s.execute(select(AuditLog).where(AuditLog.case_id == case_id).order_by(AuditLog.id))).scalars()
        return [{"id": str(a.id), "action": a.action, "actor_email": a.actor_email, "target_type": a.target_type,
                 "target_id": a.target_id, "payload": a.payload, "at": a.at.isoformat(), "hash": a.hash,
                 "prev_hash": a.prev_hash} for a in rows]


@r.get("/metrics/runs")
async def metrics(limit: int = Query(50, ge=1, le=200), p: Principal = ANY_ROLE) -> list[dict[str, Any]]:
    async with tenant_session(str(p.org_id)) as s:
        runs = (await s.execute(select(Run).where(Run.org_id == p.org_id).order_by(Run.started_at.desc())
                                .limit(limit))).scalars().all()
        calls = (await s.execute(select(LLMCall).where(LLMCall.case_id.in_([x.case_id for x in runs])))).scalars().all() \
            if runs else []
    out = []
    for run in runs:
        end = run.finished_at or datetime.now(UTC)
        # stage rows: LLM calls of this run, plus doc-level calls (intake/extraction) since the previous run
        mine = [c for c in calls if c.run_id == run.id or (c.run_id is None and c.case_id == run.case_id
                                                           and c.created_at <= end)]
        out.append({
            "run_id": str(run.id), "case_id": str(run.case_id), "trigger": run.trigger, "status": run.status,
            "total_ms": int((end - run.started_at).total_seconds() * 1000),
            "total_cost_usd": round(sum(c.cost_usd for c in mine), 6),
            "stages": [{"stage": c.stage, "model": c.model, "latency_ms": c.latency_ms, "input_tokens": c.input_tokens,
                        "output_tokens": c.output_tokens, "cached_tokens": c.cached_tokens, "cost_usd": c.cost_usd,
                        "attempts": c.attempts, "status": c.status} for c in mine],
        })
    return out