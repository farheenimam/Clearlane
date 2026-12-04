"""Provider-agnostic LLM interface. All LLM calls in the product go through `LLMProvider`."""
from __future__ import annotations

import asyncio
import random
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

from pydantic import BaseModel


@dataclass(frozen=True)
class TextPart:
    text: str


@dataclass(frozen=True)
class BlobPart:
    data: bytes
    mime_type: str


Part = TextPart | BlobPart


@dataclass
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cached_tokens: int = 0


@dataclass
class LLMResult:
    text: str
    data: Any  # validated pydantic object if a schema was given
    model: str
    latency_ms: int
    attempts: int
    usage: Usage = field(default_factory=Usage)
    cost_usd: float = 0.0


class LLMError(Exception):
    """Raised after retries are exhausted or for non-retryable errors. Message never contains secrets."""

    def __init__(self, kind: str, message: str, retryable: bool = False) -> None:
        super().__init__(f"{kind}: {message}")
        self.kind = kind
        self.retryable = retryable


CallRecorder = Callable[[dict[str, Any]], Awaitable[None]]


class LLMProvider(Protocol):
    name: str

    async def generate(
        self, *, stage: str, system: str, parts: list[Part], schema: type[BaseModel] | None = None,
        recorder: CallRecorder | None = None,
    ) -> LLMResult: ...

    async def embed(self, texts: list[str], *, task_type: str = "RETRIEVAL_DOCUMENT") -> list[list[float]]: ...

    @property
    def available(self) -> bool: ...


# ---------------------------------------------------------------- resilience primitives
class CircuitOpen(LLMError):
    def __init__(self, model: str) -> None:
        super().__init__("circuit_open", f"model {model} temporarily disabled after repeated failures", True)


class CircuitBreaker:
    def __init__(self, failures: int, cooldown_s: float) -> None:
        self.max_failures = failures
        self.cooldown_s = cooldown_s
        self.failures = 0
        self.opened_at: float | None = None

    def check(self, model: str) -> None:
        if self.opened_at is None:
            return
        if time.monotonic() - self.opened_at >= self.cooldown_s:
            self.opened_at = None  # half-open: allow one trial
            self.failures = self.max_failures - 1
            return
        raise CircuitOpen(model)

    def success(self) -> None:
        self.failures = 0
        self.opened_at = None

    def failure(self) -> None:
        self.failures += 1
        if self.failures >= self.max_failures:
            self.opened_at = time.monotonic()


class TokenBucket:
    """Requests-per-minute limiter (client side) to stay inside the key's quota."""

    def __init__(self, rpm: int) -> None:
        self.capacity = max(1, rpm)
        self.tokens = float(self.capacity)
        self.rate = self.capacity / 60.0
        self.updated = time.monotonic()
        self.lock = asyncio.Lock()

    async def acquire(self) -> None:
        async with self.lock:
            while True:
                now = time.monotonic()
                self.tokens = min(self.capacity, self.tokens + (now - self.updated) * self.rate)
                self.updated = now
                if self.tokens >= 1:
                    self.tokens -= 1
                    return
                await asyncio.sleep((1 - self.tokens) / self.rate)


def backoff_delay(attempt: int, base: float, cap: float, retry_after: float | None = None) -> float:
    if retry_after is not None:
        return min(cap, max(0.0, retry_after))
    return float(min(cap, base * (2 ** (attempt - 1)) * (0.5 + random.random())))
