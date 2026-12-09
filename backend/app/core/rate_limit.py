"""
Prosty limiter prób (okno przesuwne, w pamięci procesu).

Backend działa jako jeden proces uvicorn, więc pamięć procesu wystarcza. Przy kilku
procesach/serwerach trzeba by przenieść liczniki do Redisa albo Postgresa.

Użycie:
    hit("login-ip", client_ip, max_hits=20, window=300)   # rzuca 429, gdy limit przekroczony
    Depends(limit_by_ip("register", 5, 3600))              # jako zależność endpointu
"""

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from app.core.config import settings

_lock = threading.Lock()
_hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
_last_sweep = time.monotonic()


def _sweep(now: float) -> None:
    """Co kilka minut usuwamy puste/stare klucze, żeby pamięć nie rosła bez końca."""
    global _last_sweep
    if now - _last_sweep < 300:
        return
    _last_sweep = now
    for key in [k for k, q in _hits.items() if not q or now - q[-1] > 86400]:
        del _hits[key]


def hit(bucket: str, key: str | None, max_hits: int, window: int) -> None:
    """Rejestruje próbę. Gdy w ostatnich `window` sekundach było już `max_hits` prób — 429."""
    if not settings.RATE_LIMIT_ENABLED or not key:
        return
    now = time.monotonic()
    with _lock:
        _sweep(now)
        q = _hits[(bucket, key.lower())]
        while q and now - q[0] >= window:
            q.popleft()
        if len(q) >= max_hits:
            retry = int(window - (now - q[0])) + 1
            raise HTTPException(
                status_code=429,
                detail={"code": "RATE_LIMITED", "retry_after": retry},
                headers={"Retry-After": str(retry)},
            )
        q.append(now)


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def limit_by_ip(bucket: str, max_hits: int, window: int):
    """Zależność FastAPI: limit prób z jednego adresu IP."""

    def dependency(request: Request) -> None:
        hit(bucket, client_ip(request), max_hits, window)

    return dependency


def reset() -> None:
    """Dla testów."""
    with _lock:
        _hits.clear()
