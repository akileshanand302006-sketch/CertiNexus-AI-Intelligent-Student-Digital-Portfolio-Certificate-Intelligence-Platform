"""
CertiNexus AI — FastAPI Backend Application

Main entry point for the API server powered by Supabase PostgreSQL, Auth, Realtime & Storage.
Enforces SlowAPI rate limiting, strict CORS, CSP & security response headers, and RBAC routers.
"""

import os
import sys
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

# Add project root and backend to path for ML and app imports
_backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_project_root = os.path.dirname(_backend_dir)
for _p in [_project_root, _backend_dir]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

from app.api import admin, analytics, auth, certificates, chat, ml, portfolio, resume, search, security, users
from app.core.config import settings
from app.core.security import limiter
from app.database.connection import check_database_health, create_tables
from app.services.supabase_service import check_storage_health


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application startup and shutdown."""
    db_health = check_database_health()
    if db_health.get("status") == "healthy":
        print(f"Connected to {db_health.get('database')} ({db_health.get('database_name')})")
    else:
        print(f"Database notice: {db_health.get('error', 'degraded mode')}")

    storage_health = check_storage_health()
    if storage_health.get("connected"):
        print(f"Connected to Supabase Storage buckets: {storage_health.get('buckets')}")

    try:
        create_tables()
    except Exception as e:
        print(f"Database metadata verification notice: {e}")

    os.makedirs(settings.STORAGE_PATH, exist_ok=True)
    yield
    print("Application shutting down gracefully")


app = FastAPI(
    title="CertiNexus AI",
    description="Intelligent Student Digital Portfolio & Certificate Intelligence API",
    version="2.0.0",
    lifespan=lifespan,
)

# Rate Limiter (Redis in multi-instance deployments, memory:// in dev)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Explicit CORS Allowlist (never wildcard when allow_credentials=True)
origins = settings.CORS_ORIGINS or ["http://localhost:5173", "http://127.0.0.1:5173"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Request-ID"],
    expose_headers=["X-Request-ID", "X-RateLimit-Limit", "X-RateLimit-Remaining"],
)


@app.middleware("http")
async def security_headers_and_request_id_middleware(request: Request, call_next):
    req_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    response = await call_next(request)
    response.headers["X-Request-ID"] = req_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), geolocation=(), microphone=(self)"
    response.headers["X-XSS-Protection"] = "0"
    if not settings.DEBUG and request.url.scheme == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


# Routes
app.include_router(auth.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(security.router, prefix="/api/security", tags=["Security & Collaboration"])
app.include_router(users.router, prefix="/api/users", tags=["Users"])
app.include_router(users.router, prefix="/api", tags=["Profile"])
app.include_router(certificates.router, prefix="/api/certificates", tags=["Certificates"])
app.include_router(analytics.router, prefix="/api/analytics", tags=["Analytics"])
app.include_router(portfolio.router, prefix="/api/portfolio", tags=["Portfolio"])
app.include_router(resume.router, prefix="/api/resume", tags=["Resume"])
app.include_router(chat.router, prefix="/api/chat", tags=["AI Chatbot"])
app.include_router(search.router, prefix="/api/search", tags=["Search"])
app.include_router(admin.router, prefix="/api/admin", tags=["Admin / ML Research"])
app.include_router(ml.router, prefix="/api/ml", tags=["ML Intelligence"])


@app.get("/health")
@app.get("/api/health")
async def health_check():
    """Supabase PostgreSQL, Storage & Backend health check endpoint."""
    db_health = check_database_health()
    storage_health = check_storage_health()
    return {
        "status": db_health["status"],
        "database": db_health["database"],
        "database_name": db_health.get("database_name", "postgres"),
        "storage": "supabase" if storage_health.get("connected") else settings.STORAGE_TYPE,
        "storage_buckets": storage_health.get("buckets", []),
        "service": "CertiNexus AI",
        "version": settings.VERSION,
    }


@app.get("/ready")
@app.get("/api/ready")
async def readiness_check():
    """Readiness probe validating database connectivity without leaking credentials."""
    db_health = check_database_health()
    ready = db_health.get("status") == "healthy"
    return {
        "ready": ready,
        "database": db_health.get("database"),
        "rate_limiter": "redis" if (os.environ.get("REDIS_URL") or "").startswith("redis") else "memory",
    }
