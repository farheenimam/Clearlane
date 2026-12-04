"""Application settings (env only; secrets never logged)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(ROOT / ".env"), env_file_encoding="utf-8", extra="ignore")

    app_env: Literal["development", "test", "loadtest", "demo", "production"] = "development"
    gemini_api_key: SecretStr | None = None
    llm_provider: Literal["gemini", "stub"] = "gemini"
    database_url: str | None = None
    jwt_secret: SecretStr = SecretStr("dev-only-change-me-0123456789abcdef")
    signing_secret: SecretStr | None = None
    cors_origins: str = "http://localhost:3000"
    storage_dir: Path = ROOT / "data" / "objects"
    public_api_base: str = ""  # "" => relative URLs (/v1/files/...), works behind the Next.js rewrite
    embedded_worker: bool = True
    low_confidence_threshold: float = 0.80
    max_upload_bytes: int = 15 * 1024 * 1024
    max_pdf_pages: int = 30
    session_ttl_minutes: int = 12 * 60
    retrieval_min_score: float = 0.55
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: SecretStr | None = None
    smtp_from: str | None = None
    otel_exporter_otlp_endpoint: str | None = None
    otel_console: bool = False

    @property
    def is_prod_like(self) -> bool:
        return self.app_env in ("demo", "production")

    def signing_key(self) -> bytes:
        s = self.signing_secret or self.jwt_secret
        return s.get_secret_value().encode()


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if s.llm_provider == "stub" and s.app_env not in ("loadtest", "test"):
        raise RuntimeError("LLM_PROVIDER=stub is only allowed when APP_ENV=loadtest or test")
    if s.is_prod_like and s.jwt_secret.get_secret_value().startswith("dev-only"):
        raise RuntimeError("JWT_SECRET must be set for demo/production")
    return s


@lru_cache
def model_config() -> dict[str, Any]:
    with open(Path(__file__).with_name("models.yaml"), encoding="utf-8") as f:
        return dict(yaml.safe_load(f))


def stage_config(stage: str) -> dict[str, Any]:
    cfg = model_config()
    merged = dict(cfg["defaults"])
    merged.update(cfg["stages"][stage])
    return merged
