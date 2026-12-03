import logging

from dotenv import load_dotenv
from langchain_openai import ChatOpenAI
from pydantic import BaseModel

from tools.config import env

load_dotenv()

logger = logging.getLogger(__name__)

nvidia_key = env("NVIDIA_API_KEY")
google_key = env("GOOGLE_API_KEY") or env("GEMINI_API_KEY")

if not nvidia_key and not google_key:
    raise RuntimeError(
        "Set NVIDIA_API_KEY (free at build.nvidia.com) or GOOGLE_API_KEY "
        "(free Gemini key from aistudio.google.com) for the AI service."
    )

_COMMON = {"temperature": 0.2, "max_retries": 2, "timeout": 90}

nvidia_llm = (
    ChatOpenAI(
        model=env("NVIDIA_MODEL", "nvidia/nemotron-3-nano-30b-a3b"),
        base_url="https://integrate.api.nvidia.com/v1",
        api_key=nvidia_key,
        **_COMMON,
    )
    if nvidia_key
    else None
)

# Optional free fallback model through Google's OpenAI-compatible endpoint, so
# no extra dependency is needed. Used automatically if NVIDIA fails/rate-limits.
gemini_llm = (
    ChatOpenAI(
        model=env("GEMINI_MODEL", "gemini-2.5-flash"),
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
        api_key=google_key,
        **_COMMON,
    )
    if google_key
    else None
)

# Kept for backwards compatibility with modules that import ``llm``.
llm = nvidia_llm or gemini_llm


def structured_output(schema: type[BaseModel]):
    """Structured-output runnable with an automatic second-model fallback."""
    models = [m for m in (nvidia_llm, gemini_llm) if m is not None]
    runnables = [
        m.with_structured_output(schema, method="function_calling") for m in models
    ]
    primary, *fallbacks = runnables
    if fallbacks:
        return primary.with_fallbacks(fallbacks)
    return primary
