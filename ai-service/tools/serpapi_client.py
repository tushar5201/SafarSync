"""One hardened SerpAPI client shared by the flight and hotel tools.

Why this exists: the old code turned *every* failure (bad key, exhausted quota,
invalid parameters, timeouts) into the same vague
"temporarily unavailable" message and never retried. Here each failure is
classified, transient errors are retried, identical searches are cached to save
the free-tier quota, and the real reason is logged (with the key redacted).
"""

import json
import logging
import re
import threading
import time

import requests

from .config import env

logger = logging.getLogger(__name__)

BASE_URL = "https://serpapi.com/search.json"
REQUEST_TIMEOUT_SECONDS = 40
MAX_ATTEMPTS = 3
CACHE_TTL_SECONDS = 6 * 60 * 60
CACHE_MAX_ENTRIES = 256

_cache: dict[str, tuple[float, dict]] = {}
_cache_lock = threading.Lock()


class SerpApiError(RuntimeError):
    """``kind`` is one of: config, auth, quota, bad_request, no_results, unavailable."""

    def __init__(self, message: str, kind: str):
        super().__init__(message)
        self.kind = kind


def _redact(text: str, key: str | None) -> str:
    if key:
        text = text.replace(key, "[REDACTED]")
    return re.sub(r"(?i)(api[_-]?key\s*[=:]\s*)[^&\s,]+", r"\1[REDACTED]", text)


def _cache_key(params: dict) -> str:
    safe = {k: v for k, v in params.items() if k != "api_key"}
    return json.dumps(safe, sort_keys=True, default=str)


def _classify_http_error(status: int, provider_error: str) -> SerpApiError:
    lowered = provider_error.lower()
    if status in (401, 403) or "invalid api key" in lowered:
        return SerpApiError(
            "the SerpAPI key was rejected (invalid or disabled)", "auth"
        )
    if status == 429 or "run out of searches" in lowered or "throughput" in lowered:
        return SerpApiError(
            "the SerpAPI quota/rate limit has been reached", "quota"
        )
    if status == 400:
        return SerpApiError(
            f"SerpAPI rejected the search parameters ({provider_error or 'HTTP 400'})",
            "bad_request",
        )
    return SerpApiError(f"SerpAPI returned HTTP {status}", "unavailable")


def serp_search(params: dict, label: str) -> dict:
    """Run a SerpAPI search and return the parsed JSON.

    Raises :class:`SerpApiError` with a classified ``kind``.
    """
    api_key = env("SERPAPI_KEY")
    if not api_key:
        raise SerpApiError("SERPAPI_KEY is not configured", "config")

    cache_key = _cache_key(params)
    now = time.time()
    with _cache_lock:
        cached = _cache.get(cache_key)
        if cached and now - cached[0] < CACHE_TTL_SECONDS:
            logger.info("SerpAPI %s search served from cache", label)
            return cached[1]

    full_params = {**params, "api_key": api_key}
    last_error: SerpApiError | None = None

    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            response = requests.get(
                BASE_URL, params=full_params, timeout=REQUEST_TIMEOUT_SECONDS
            )
        except requests.RequestException as exc:
            logger.warning(
                "SerpAPI %s request failed (attempt %s/%s): %s",
                label, attempt, MAX_ATTEMPTS, type(exc).__name__,
            )
            last_error = SerpApiError(
                "could not reach SerpAPI (network/timeout)", "unavailable"
            )
        else:
            try:
                payload = response.json()
            except ValueError:
                payload = None

            provider_error = ""
            if isinstance(payload, dict) and isinstance(payload.get("error"), str):
                provider_error = _redact(payload["error"], api_key)

            if response.status_code >= 400:
                last_error = _classify_http_error(response.status_code, provider_error)
                logger.warning(
                    "SerpAPI %s failed with HTTP %s: %s",
                    label, response.status_code, provider_error or "(no message)",
                )
            elif not isinstance(payload, dict):
                last_error = SerpApiError("SerpAPI returned an unreadable response", "unavailable")
            elif provider_error:
                lowered = provider_error.lower()
                if "hasn't returned any results" in lowered or "no results" in lowered:
                    raise SerpApiError(provider_error, "no_results")
                logger.warning("SerpAPI %s error: %s", label, provider_error)
                raise SerpApiError(
                    f"SerpAPI could not run the search ({provider_error})",
                    "bad_request",
                )
            else:
                with _cache_lock:
                    if len(_cache) >= CACHE_MAX_ENTRIES:
                        _cache.pop(next(iter(_cache)))
                    _cache[cache_key] = (time.time(), payload)
                return payload

        # Only transient problems are worth retrying.
        if last_error is None or last_error.kind != "unavailable":
            break
        if attempt < MAX_ATTEMPTS:
            time.sleep(1.5 * attempt)

    assert last_error is not None
    raise last_error
