from __future__ import annotations

import pytest

from app.core.resilience import RetryableError
from app.services.library import BY_SLUG, CATALOG, PatientLLM


class Flaky:
    def __init__(self, fails: int) -> None:
        self.fails, self.calls = fails, 0

    async def embed(self, texts: list[str]) -> list[list[float]]:
        self.calls += 1
        if self.calls <= self.fails:
            raise RetryableError("gemini 429")
        return [[1.0] for _ in texts]


async def test_patient_llm_waits_out_rate_limits() -> None:
    inner = Flaky(fails=3)
    out = await PatientLLM(inner, wait_s=0, tries=5).embed(["a"])  # type: ignore[arg-type]
    assert out == [[1.0]] and inner.calls == 4


async def test_patient_llm_gives_up_eventually() -> None:
    with pytest.raises(RetryableError):
        await PatientLLM(Flaky(fails=99), wait_s=0, tries=3).embed(["a"])  # type: ignore[arg-type]


def test_catalog_slugs_unique_and_adilet() -> None:
    assert len(BY_SLUG) == len(CATALOG)
    assert all(law.url.startswith("https://adilet.zan.kz/rus/docs/") for law in CATALOG)


def test_seed_slugs_ignores_unknown_and_blank() -> None:
    from app.services.library import seed_slugs

    assert seed_slugs(" labor-code, ,nope,consumer-protection") == {
        "labor-code",
        "consumer-protection",
    }
    assert seed_slugs("") == set()


def test_default_seed_is_small_laws_only() -> None:
    """#232: the free embedding quota is shared with users; big codes are not seeded by default."""
    from app.core.config import Settings
    from app.services.library import seed_slugs

    assert seed_slugs(Settings().library_seed) == {"labor-code", "consumer-protection"}
