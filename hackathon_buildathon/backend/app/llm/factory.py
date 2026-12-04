"""Provider selection. The stub exists ONLY for the load test (APP_ENV=loadtest) and unit tests."""
from __future__ import annotations

import asyncio
import json
from functools import lru_cache

from pydantic import BaseModel

from app.config.settings import get_settings, model_config
from app.llm.gemini import GeminiProvider
from app.llm.provider import CallRecorder, LLMProvider, LLMResult, Part


class StubProvider:
    """Load-test stub: returns schema-valid EMPTY outputs after a fixed delay. Refused outside loadtest/test."""

    name = "stub"

    def __init__(self, delay_s: float = 0.05) -> None:
        if get_settings().app_env not in ("loadtest", "test"):
            raise RuntimeError("StubProvider is only allowed in loadtest/test")
        self.delay_s = delay_s

    @property
    def available(self) -> bool:
        return True

    async def generate(self, *, stage: str, system: str, parts: list[Part], schema: type[BaseModel] | None = None,
                       recorder: CallRecorder | None = None) -> LLMResult:
        await asyncio.sleep(self.delay_s)
        data = None
        text = ""
        if schema is not None:
            from app.llm.stub_payloads import empty_payload

            payload = empty_payload(schema)
            data = schema.model_validate(payload)
            text = json.dumps(payload)
        res = LLMResult(text=text, data=data, model="stub", latency_ms=int(self.delay_s * 1000), attempts=1)
        if recorder:
            await recorder({"stage": stage, "model": "stub", "latency_ms": res.latency_ms, "input_tokens": 0,
                            "output_tokens": 0, "cached_tokens": 0, "cost_usd": 0.0, "attempts": 1,
                            "status": "ok", "error_class": None})
        return res

    async def embed(self, texts: list[str], *, task_type: str = "RETRIEVAL_DOCUMENT") -> list[list[float]]:
        dim = int(model_config()["embedding"]["dimensions"])
        return [[0.0] * dim for _ in texts]


@lru_cache
def get_provider() -> LLMProvider:
    s = get_settings()
    if s.llm_provider == "stub":
        return StubProvider()
    return GeminiProvider()
