"""Google Gemini implementation of LLMProvider (official google-genai SDK).

- strict JSON response schema + server-side Pydantic validation (one repair retry with the validation error)
- timeouts, bounded retries with jittered exponential backoff on 429/5xx/timeouts, per-model circuit breaker,
  client-side RPM token bucket
- every call recorded (stage, model, latency, tokens, cost, attempts, status) via the recorder callback
The API key is read from settings and never logged or included in error messages.
"""
from __future__ import annotations

import asyncio
import re
import time
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, ValidationError

from app.agents.schemas import inline_json_schema
from app.config.settings import get_settings, model_config, stage_config
from app.llm.provider import (
    BlobPart,
    CallRecorder,
    CircuitBreaker,
    LLMError,
    LLMResult,
    Part,
    TextPart,
    TokenBucket,
    Usage,
    backoff_delay,
)

RETRYABLE_CODES = {408, 429, 500, 502, 503, 504}
_KEYLIKE = re.compile(r"AIza[0-9A-Za-z_\-]{20,}")


def _scrub(msg: str) -> str:
    return _KEYLIKE.sub("[redacted]", msg)[:300]


def _cost(model: str, usage: Usage) -> float:
    p = model_config().get("prices", {}).get(model)
    if not p:
        return 0.0
    billable_in = max(0, usage.input_tokens - usage.cached_tokens)
    return round(
        (billable_in * p["input"] + usage.cached_tokens * p.get("cached", 0) + usage.output_tokens * p["output"])
        / 1_000_000, 6,
    )


class GeminiProvider:
    name = "gemini"

    def __init__(self) -> None:
        s = get_settings()
        self._key = s.gemini_api_key.get_secret_value() if s.gemini_api_key else None
        self._client: genai.Client | None = genai.Client(api_key=self._key) if self._key else None
        cfg = model_config()
        d = cfg["defaults"]
        self._breakers: dict[str, CircuitBreaker] = {}
        self._buckets: dict[str, TokenBucket] = {}
        self._breaker_args = (int(d["breaker_failures"]), float(d["breaker_cooldown_s"]))
        self._rpm: dict[str, int] = cfg.get("rpm", {})

    @property
    def available(self) -> bool:
        return self._client is not None

    def _breaker(self, model: str) -> CircuitBreaker:
        return self._breakers.setdefault(model, CircuitBreaker(*self._breaker_args))

    def _bucket(self, model: str) -> TokenBucket:
        return self._buckets.setdefault(model, TokenBucket(int(self._rpm.get(model, 10))))

    @staticmethod
    def _to_parts(parts: list[Part]) -> list[types.Part]:
        out: list[types.Part] = []
        for p in parts:
            if isinstance(p, TextPart):
                out.append(types.Part.from_text(text=p.text))
            elif isinstance(p, BlobPart):
                out.append(types.Part.from_bytes(data=p.data, mime_type=p.mime_type))
        return out

    async def generate(
        self, *, stage: str, system: str, parts: list[Part], schema: type[BaseModel] | None = None,
        recorder: CallRecorder | None = None, _model: str | None = None,
    ) -> LLMResult:
        sc = stage_config(stage)
        chain = [_model] if _model else [str(sc["model"]), *sc.get("fallback", [])]
        last: LLMError | None = None
        # shortcut: ordered fallback on overload/timeouts; a router with live health stats would be the upgrade
        for m in chain:
            try:
                return await self._generate(stage, system, parts, schema, recorder, m)
            except LLMError as e:
                last = e
                if not e.retryable:
                    raise
        raise last or LLMError("unknown", "no model available")

    async def _generate(self, stage: str, system: str, parts: list[Part], schema: type[BaseModel] | None,
                        recorder: CallRecorder | None, model: str) -> LLMResult:
        if self._client is None:
            raise LLMError("not_configured", "GEMINI_API_KEY is not set")
        sc = stage_config(stage)
        cfg_kwargs: dict[str, Any] = {
            "system_instruction": system,
            "temperature": float(sc.get("temperature", 0.0)),
            "max_output_tokens": int(sc["max_output_tokens"]),
            "http_options": types.HttpOptions(timeout=int(float(sc["timeout_s"]) * 1000)),
        }
        if schema is not None:
            cfg_kwargs["response_mime_type"] = "application/json"
            cfg_kwargs["response_json_schema"] = inline_json_schema(schema)
        contents: list[Any] = [types.Content(role="user", parts=self._to_parts(parts))]
        max_retries = int(sc["max_retries"])
        attempt = 0
        repair_used = False
        started = time.monotonic()
        usage = Usage()
        last_err: LLMError | None = None
        breaker = self._breaker(model)
        while attempt <= max_retries:
            attempt += 1
            try:
                breaker.check(model)
                await self._bucket(model).acquire()
                resp = await asyncio.wait_for(
                    self._client.aio.models.generate_content(
                        model=model, contents=contents, config=types.GenerateContentConfig(**cfg_kwargs),
                    ),
                    timeout=float(sc["timeout_s"]) + 5,
                )
                um = resp.usage_metadata
                if um is not None:
                    usage.input_tokens += um.prompt_token_count or 0
                    usage.output_tokens += (um.candidates_token_count or 0) + (um.thoughts_token_count or 0)
                    usage.cached_tokens += um.cached_content_token_count or 0
                text = resp.text or ""
                data: Any = None
                if schema is not None:
                    try:
                        data = schema.model_validate_json(text)
                    except ValidationError as ve:
                        if repair_used:
                            raise LLMError("malformed_output", "schema validation failed twice") from ve
                        repair_used = True
                        contents.append(types.Content(role="model", parts=[types.Part.from_text(text=text[:20000])]))
                        contents.append(types.Content(role="user", parts=[types.Part.from_text(
                            text="Your JSON did not validate against the schema. Errors:\n"
                            + str(ve)[:2000] + "\nReturn only corrected JSON.")]))
                        attempt -= 1  # repair does not count as a transport retry
                        continue
                breaker.success()
                res = LLMResult(
                    text=text, data=data, model=model, latency_ms=int((time.monotonic() - started) * 1000),
                    attempts=attempt, usage=usage, cost_usd=_cost(model, usage),
                )
                await self._record(recorder, stage, res, "ok", None)
                return res
            except LLMError as e:
                last_err = e
                if not e.retryable:
                    break
            except TimeoutError:
                breaker.failure()
                last_err = LLMError("timeout", f"no response within {sc['timeout_s']}s", True)
            except genai_errors.APIError as e:
                code = int(getattr(e, "code", 0) or 0)
                retryable = code in RETRYABLE_CODES
                if retryable:
                    breaker.failure()
                last_err = LLMError(f"http_{code}", _scrub(str(getattr(e, "message", "") or "")), retryable)
                if not retryable:
                    break
                retry_after = None
                m = re.search(r"retry in ([\d.]+)s", str(e), re.I)
                if m:
                    retry_after = float(m.group(1))
                if attempt <= max_retries:
                    await asyncio.sleep(backoff_delay(attempt, float(sc["backoff_base_s"]),
                                                      float(sc["backoff_max_s"]), retry_after))
                continue
            except Exception as e:  # network errors etc.
                breaker.failure()
                last_err = LLMError("transport", type(e).__name__, True)
            if last_err and last_err.retryable and attempt <= max_retries:
                await asyncio.sleep(backoff_delay(attempt, float(sc["backoff_base_s"]), float(sc["backoff_max_s"])))
        err = last_err or LLMError("unknown", "generation failed")
        res = LLMResult(text="", data=None, model=model, latency_ms=int((time.monotonic() - started) * 1000),
                        attempts=attempt, usage=usage, cost_usd=_cost(model, usage))
        await self._record(recorder, stage, res, "error", err.kind)
        raise err

    async def embed(self, texts: list[str], *, task_type: str = "RETRIEVAL_DOCUMENT") -> list[list[float]]:
        if self._client is None:
            raise LLMError("not_configured", "GEMINI_API_KEY is not set")
        emb = model_config()["embedding"]
        model = str(emb["model"])
        out: list[list[float]] = []
        for t in texts:  # one text per call: gemini-embedding-2 treats a list as ONE multi-part input
            for attempt in range(1, 7):
                try:
                    await self._bucket(model).acquire()
                    resp = await self._client.aio.models.embed_content(
                        model=model, contents=t,
                        config=types.EmbedContentConfig(task_type=task_type,
                                                        output_dimensionality=int(emb["dimensions"])),
                    )
                    out.append(list((resp.embeddings or [])[0].values or []))
                    break
                except genai_errors.APIError as e:
                    if int(getattr(e, "code", 0) or 0) not in RETRYABLE_CODES or attempt == 6:
                        raise LLMError(f"http_{getattr(e, 'code', 0)}", "embedding failed") from None
                    await asyncio.sleep(backoff_delay(attempt, 5.0, 60.0))
        return out

    @staticmethod
    async def _record(recorder: CallRecorder | None, stage: str, res: LLMResult, status: str,
                      error_class: str | None) -> None:
        if recorder is None:
            return
        await recorder({
            "stage": stage, "model": res.model, "latency_ms": res.latency_ms, "input_tokens": res.usage.input_tokens,
            "output_tokens": res.usage.output_tokens, "cached_tokens": res.usage.cached_tokens,
            "cost_usd": res.cost_usd, "attempts": res.attempts, "status": status, "error_class": error_class,
        })
