"""FastAPI app: security headers, CORS, structured logging, optional OpenTelemetry, embedded worker."""
from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import structlog
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import r
from app.config.settings import get_settings
from app.db import ensure_database, system_session
from app.migrate import migrate

REDACT = {"password", "gemini_api_key", "api_key", "authorization", "cookie", "session", "jwt_secret"}


def _redact(_: Any, __: str, ev: dict[str, Any]) -> dict[str, Any]:
    for k in list(ev):
        if k.lower() in REDACT:
            ev[k] = "[redacted]"
    return ev


structlog.configure(processors=[structlog.processors.add_log_level, structlog.processors.TimeStamper(fmt="iso"),
                                _redact, structlog.processors.JSONRenderer()])
log = structlog.get_logger()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    s = get_settings()
    await ensure_database()
    await migrate()
    stop = asyncio.Event()
    task = None
    if s.embedded_worker:
        from app.pipeline.orchestrator import HANDLERS
        from app.pipeline.queue import worker_loop

        task = asyncio.create_task(worker_loop(HANDLERS, stop))
    log.info("startup", env=s.app_env, llm=s.llm_provider, gemini_configured=bool(s.gemini_api_key
             and s.gemini_api_key.get_secret_value()))
    yield
    stop.set()
    if task:
        await task


app = FastAPI(title="Import Document Cross-Check API", version="0.1.0", lifespan=lifespan,
              docs_url="/v1/docs", openapi_url="/v1/openapi.json")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in get_settings().cors_origins.split(",")],
                   allow_credentials=True, allow_methods=["GET", "POST", "PUT"],
                   allow_headers=["Content-Type", "X-CSRF-Token", "Last-Event-ID"])


@app.middleware("http")
async def headers(request: Request, call_next: Any) -> Any:
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    resp.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
    if get_settings().is_prod_like:
        resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return resp


@app.exception_handler(HTTPException)
async def http_err(_: Request, exc: HTTPException) -> JSONResponse:
    d = exc.detail if isinstance(exc.detail, dict) else {"code": "error", "message": str(exc.detail)}
    return JSONResponse(d, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def val_err(_: Request, exc: RequestValidationError) -> JSONResponse:
    errs = [{"loc": e.get("loc"), "msg": e.get("msg")} for e in exc.errors()][:10]
    return JSONResponse({"code": "validation_error", "message": "invalid request", "details": {"errors": errs}}, 422)


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception) -> JSONResponse:
    log.error("unhandled", path=request.url.path, error=type(exc).__name__, detail=str(exc).splitlines()[0][:300] if str(exc) else "")
    return JSONResponse({"code": "internal", "message": "internal error"}, 500)


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/readyz")
async def readyz() -> JSONResponse:
    """Like /healthz but also proves the database answers (used by scripts/check_auth.py)."""
    try:
        async with system_session() as s:
            from sqlalchemy import text

            await s.execute(text("SELECT 1"))
    except Exception as e:  # noqa: BLE001
        return JSONResponse({"status": "db_unavailable", "error": type(e).__name__}, status_code=503)
    return JSONResponse({"status": "ok"})


app.include_router(r)

if get_settings().otel_console or get_settings().otel_exporter_otlp_endpoint:
    from opentelemetry import trace
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor, ConsoleSpanExporter

    tp = TracerProvider()
    tp.add_span_processor(BatchSpanProcessor(ConsoleSpanExporter()))
    trace.set_tracer_provider(tp)
    FastAPIInstrumentor.instrument_app(app)

logging.getLogger("uvicorn.access").setLevel(logging.WARNING)