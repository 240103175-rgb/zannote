"""Seed/refresh the built-in law library once: `python -m app.library` (used by compose/CI)."""

import asyncio

from app.core.config import get_settings
from app.db import get_sessionmaker
from app.integrations.gemini import get_llm
from app.services.library import sync_library


async def main() -> None:
    settings = get_settings()
    async with get_sessionmaker()() as session:
        print(await sync_library(session, get_llm(settings), settings))


if __name__ == "__main__":
    asyncio.run(main())
