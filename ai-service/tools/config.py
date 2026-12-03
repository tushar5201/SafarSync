"""Small helpers for reading configuration safely.

Windows-edited ``.env`` files, copy/pasted keys and docker-compose quoting often
leave a trailing ``\\r``, spaces or quotes on a value. That silently turns a valid
API key into an invalid one (HTTP 401), so every key is cleaned here.
"""

import os


def env(name: str, default: str | None = None) -> str | None:
    value = os.getenv(name)
    if value is None:
        return default
    cleaned = value.strip().strip("\"'").strip()
    return cleaned or default
