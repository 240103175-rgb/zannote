"""Typed settings from env (`ZN_*`); see `.env.example`. No real secrets have defaults."""

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import BeforeValidator, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ZN_", env_file=".env", extra="ignore")

    env: Literal["local", "test", "dev", "prod"] = "local"
    service_name: str = "zannote-api"
    public_web_url: str = "http://localhost:3000"
    public_api_url: str = "http://localhost:8000"

    database_url: str = "postgresql+asyncpg://zannote:zannote@localhost:5432/zannote"
    db_pool_size: int = 10
    db_max_overflow: int = 5
    redis_url: str = "redis://localhost:6379/0"

    session_secret: SecretStr = SecretStr("dev-only-change-me-dev-only-change-me")
    session_ttl_seconds: int = 60 * 60 * 24 * 14
    # admin step-up (#319): a separate, short-lived login for /v1/admin
    admin_session_ttl_seconds: int = 60 * 60 * 2
    # Parent domain for the non-secret "signed in" hint cookie, so the web app on zannote.kz can
    # skip the /v1/me round trip for guests. None = host-only (local dev on localhost).
    cookie_domain: Annotated[str | None, BeforeValidator(lambda v: v or None)] = None

    # External integrations. `fake` mode = deterministic offline mocks (CI, load tests).
    llm_mode: Literal["gemini", "fake"] = "fake"
    gemini_api_key: SecretStr = SecretStr("")
    # Google refuses Gemini to Yandex Cloud egress ("User location is not supported"), so prod
    # points this at the allow-listed relay in infra/gemini-proxy. The key still goes end to end.
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    # 2.5-flash is closed to new API keys (Google 404, Dec 2026); this is Google's named successor.
    gemini_model: str = "gemini-3.5-flash-lite"
    # Asked once when the main model is overloaded or out of quota (limits are per model); empty
    # turns it off (#286).
    gemini_fallback_model: str = "gemini-3.5-flash"
    # Library laws the worker embeds (comma-separated slugs, see services/library.py). The free
    # Gemini key has a small embedding quota shared with user uploads and questions, so only
    # laws listed here are seeded; big codes can be added once the key has a paid quota.
    library_seed: str = "labor-code,consumer-protection"
    # comma-separated account ids (or emails) allowed into /app/admin; empty = no admins (#265)
    admins: str = ""
    # Pause before each 100-text embedding batch of the seed, so users keep part of the quota.
    library_pace_s: float = 75.0
    gemini_embed_model: str = "gemini-embedding-001"
    embedding_dim: int = 768

    google_client_id: str = ""
    google_client_secret: SecretStr = SecretStr("")
    dev_login_enabled: bool = True  # NEVER true in prod (enforced in main.py)

    polar_mode: Literal["sandbox", "production", "fake"] = "fake"
    polar_access_token: SecretStr = SecretStr("")
    polar_webhook_secret: SecretStr = SecretStr("whsec_dev")
    polar_product_pro: str = ""
    polar_product_team: str = ""

    telegram_mode: Literal["live", "fake"] = "fake"
    telegram_bot_token: SecretStr = SecretStr("")
    telegram_webhook_secret: SecretStr = SecretStr("tg-dev-secret")

    retrieval_top_k: int = 12
    retrieval_candidates: int = 60
    min_similarity: float = 0.30
    max_dropped_sentence_ratio: float = 0.3

    # Contract review: clauses beyond the cap are not checked (review.truncated = true)
    review_max_clauses: int = 60
    # worker job_timeout (600 s) x max_tries (4) + margin: past this a queued/running review is dead
    review_stale_after_s: int = 2700
    review_concurrency: int = 4
    review_top_k: int = 10
    # Clauses the model did not answer are asked again (#303). The wait outlasts the circuit
    # breaker's 30 s reset; no retry starts after the budget (worker job_timeout is 600 s).
    review_retry_rounds: int = 2
    review_retry_wait_s: float = 35.0
    review_retry_budget_s: float = 240.0
    # A question the model did not answer is asked again after a short pause (#307), but only if
    # another attempt as long as the failed one still fits the budget (ingress limit is 60 s).
    answer_retry_wait_s: float = 2.0
    answer_budget_s: float = 50.0

    rate_limit_per_minute: int = 30
    # adding / re-uploading / retrying documents, per user (#371): each one costs worker time and
    # Gemini embeddings shared by everyone, so one account must not be able to flood the queue
    source_limit_per_minute: int = 20
    source_limit_per_hour: int = 120
    # new accounts per IP per minute (#311); CI e2e raises it, its suite registers ~18 accounts
    register_limit_per_minute: int = 20
    admin_login_limit_per_minute: int = 5
    otel_endpoint: str = ""  # e.g. http://otel-collector.observability:4317
    log_level: str = "INFO"


@lru_cache
def get_settings() -> Settings:
    return Settings()
