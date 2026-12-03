import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.planner import router as planner_router

load_dotenv()

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    missing = [
        key for key in ("SERPAPI_KEY",) if not os.getenv(key)
    ]
    if missing:
        logger.warning(
            "Missing environment variables: %s. Planning will fail until they "
            "are configured.",
            ", ".join(missing),
        )

    if not os.getenv("AI_SERVICE_TOKEN"):
        logger.warning(
            "AI_SERVICE_TOKEN is not set. The planner endpoint is unauthenticated "
            "and should only be exposed on a private network."
        )

    yield


app = FastAPI(
    title="SafarSync AI Service",
    description="AI Backend for SafarSync",
    version="1.1.0",
    lifespan=lifespan,
)

configured_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://localhost:5000",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=configured_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(
    planner_router,
    prefix="/planner",
    tags=["Planner"],
)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "version": app.version,
    }


@app.get("/")
def home():
    return {
        "success": True,
        "message": "SafarSync AI Service is Running 🚀",
    }
