from contextlib import asynccontextmanager
from time import monotonic

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.bootstrap import seed_demo_data
from app.config import get_settings
from app.routers import (
    assessments,
    auth,
    consents,
    patients,
    plans,
    self_guided,
    sessions,
    speech,
    system,
    training,
)
from app.storage import LocalStorage
from app.store import MemoryStore, MongoStore


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    if settings.use_memory_store:
        store = MemoryStore()
        await seed_demo_data(store)
    else:
        store = MongoStore(settings.mongo_url, settings.mongo_db)
        await store.ping()
        await store.ensure_indexes()
    app.state.store = store
    app.state.storage = LocalStorage(settings.upload_dir)
    app.state.rate_limits = {}
    yield
    if isinstance(store, MongoStore):
        store.close()


app = FastAPI(
    title="RehabBridge API",
    version="0.1.0",
    description=(
        "Home rehabilitation platform. Outputs are screening/preliminary assessments, "
        "not medical diagnoses."
    ),
    lifespan=lifespan,
)
settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_and_rate_limit(request: Request, call_next):
    request_id = request.headers.get("x-request-id", "generated")
    path = request.url.path
    if path.startswith("/api/v1/auth/") or path.startswith("/api/v1/speech/"):
        now = monotonic()
        key = f"{request.client.host if request.client else 'unknown'}:{path}"
        attempts = [
            value for value in request.app.state.rate_limits.get(key, []) if now - value < 60
        ]
        limit = 30 if path.startswith("/api/v1/auth/") else 15
        if len(attempts) >= limit:
            return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"})
        attempts.append(now)
        request.app.state.rate_limits[key] = attempts
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    return response


api_prefix = "/api/v1"
for api_router in [
    auth.router,
    patients.router,
    consents.router,
    assessments.router,
    speech.router,
    plans.router,
    self_guided.router,
    sessions.router,
    training.router,
    system.router,
]:
    app.include_router(api_router, prefix=api_prefix)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "rehabbridge-api"}


@app.get("/")
async def root():
    return {
        "name": "RehabBridge API",
        "docs": "/docs",
        "warning": (
            "При внезапном ухудшении состояния, новых симптомах инсульта, сильной боли, "
            "одышке или потере сознания немедленно обратитесь в экстренную службу."
        ),
    }
