"""Per-user fixed-window rate limiter in Redis (defence in depth; ingress also limits per IP)."""

from __future__ import annotations

import time

from fastapi import HTTPException, status
from redis.asyncio import Redis


async def enforce(redis: Redis, key: str, limit: int, window_s: int = 60) -> None:
    bucket = f"rl:{key}:{int(time.time()) // window_s}"
    pipe = redis.pipeline()
    pipe.incr(bucket)
    pipe.expire(bucket, window_s + 1)
    count, _ = await pipe.execute()
    if int(count) > limit:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "rate_limited",
            headers={"Retry-After": str(window_s)},
        )
