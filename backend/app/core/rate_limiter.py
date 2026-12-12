from collections import defaultdict, deque
from threading import RLock
import time
from fastapi import Request, status
from fastapi.responses import JSONResponse

from app.core.config import get_settings


class SlidingWindowRateLimiter:
    """Thread-safe per-IP sliding-window API rate limiter."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = RLock()

    def clear(self) -> None:
        with self._lock:
            self._buckets.clear()

    def is_allowed(
        self, key: str, max_requests: int, window_seconds: int = 60
    ) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
                return False, retry_after
            bucket.append(now)
            return True, 0


rate_limiter = SlidingWindowRateLimiter()


async def rate_limit_middleware(request: Request, call_next):
    """Apply basic per-IP rate limiting to /api/* endpoints (excluding /api/health)."""
    settings = get_settings()
    path = request.url.path

    if (
        not settings.RATE_LIMIT_ENABLED
        or not path.startswith(settings.API_PREFIX)
        or path == f"{settings.API_PREFIX}/health"
        or request.method == "OPTIONS"
    ):
        return await call_next(request)

    client_ip = request.client.host if request.client else "unknown"
    is_ai_route = path.startswith(f"{settings.API_PREFIX}/ai")
    limit = (
        settings.AI_RATE_LIMIT_PER_MINUTE
        if is_ai_route
        else settings.RATE_LIMIT_PER_MINUTE
    )
    bucket_key = f"{client_ip}:{'ai' if is_ai_route else 'general'}"

    allowed, retry_after = rate_limiter.is_allowed(
        key=bucket_key, max_requests=limit, window_seconds=60
    )
    if not allowed:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(retry_after)},
            content={
                "error": {
                    "code": "rate_limit_exceeded",
                    "message": f"API rate limit exceeded ({limit} requests/min). Retry in {retry_after}s.",
                    "details": {"retry_after_seconds": retry_after},
                }
            },
        )

    return await call_next(request)
