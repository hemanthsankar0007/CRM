from __future__ import annotations

import asyncio
import hashlib
import json
import time
from dataclasses import dataclass, field

from app.schemas.ai_schema import GenerateEmailResponse


@dataclass(slots=True)
class _CacheEntry:
    response: GenerateEmailResponse
    expires_at: float


class AIResponseCache:
    """In-process TTL cache for AI-generated email responses.

    Key  = SHA-256 of the canonical (sorted) JSON of the context dict.
    Safe for concurrent async access via asyncio.Lock.
    """

    def __init__(self, ttl_seconds: int = 3600) -> None:
        self._ttl = ttl_seconds
        self._store: dict[str, _CacheEntry] = field(default_factory=dict)  # type: ignore[assignment]
        self._store = {}
        self._lock = asyncio.Lock()

    # ------------------------------------------------------------------
    # Public helpers
    # ------------------------------------------------------------------

    @staticmethod
    def make_key(context: dict) -> str:
        """Deterministic SHA-256 key from any JSON-serialisable dict."""
        canonical = json.dumps(context, sort_keys=True, ensure_ascii=True, default=str)
        return hashlib.sha256(canonical.encode()).hexdigest()

    async def get(self, key: str) -> GenerateEmailResponse | None:
        async with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            if time.monotonic() > entry.expires_at:
                del self._store[key]
                return None
            return entry.response

    async def set(self, key: str, response: GenerateEmailResponse) -> None:
        async with self._lock:
            self._store[key] = _CacheEntry(
                response=response,
                expires_at=time.monotonic() + self._ttl,
            )

    async def evict_expired(self) -> int:
        """Purge stale entries; returns count removed."""
        now = time.monotonic()
        async with self._lock:
            expired = [k for k, v in self._store.items() if now > v.expires_at]
            for k in expired:
                del self._store[k]
            return len(expired)
