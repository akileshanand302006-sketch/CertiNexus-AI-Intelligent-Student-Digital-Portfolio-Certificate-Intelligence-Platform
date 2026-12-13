"""
CertiNexus AI — Application Configuration

Loads settings from environment variables and .env file.
Provides centralized access to Supabase PostgreSQL, Supabase Auth/JWKS,
Supabase Storage, JWT, and ML parameters.
"""

import os
from pathlib import Path
from typing import List
from dotenv import load_dotenv

# Load root .env
_app_dir = Path(__file__).resolve().parent.parent
_backend_dir = _app_dir.parent
_project_root = _backend_dir.parent
env_paths = [
    _project_root / ".env",
    _backend_dir / ".env",
    _app_dir / ".env",
    Path(".env"),
]
for p in env_paths:
    if p.exists():
        load_dotenv(dotenv_path=p, override=True)
        break


class Settings:
    """Application settings class."""

    # Project metadata
    PROJECT_NAME: str = "CertiNexus AI"
    VERSION: str = "2.0.0"
    API_V1_STR: str = "/api"

    # Supabase Configuration (PostgreSQL, Auth, Storage)
    SUPABASE_URL: str = os.environ.get("SUPABASE_URL", "")
    SUPABASE_PUBLISHABLE_KEY: str = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")
    SUPABASE_SECRET_KEY: str = os.environ.get("SUPABASE_SECRET_KEY", "")
    SUPABASE_JWKS_URL: str = os.environ.get("SUPABASE_JWKS_URL", "")
    SUPABASE_DB_URL: str = os.environ.get("SUPABASE_DB_URL", "")

    # Primary SQLAlchemy Database URL (prefers Supabase PostgreSQL)
    DATABASE_URL: str = (
        os.environ.get("SUPABASE_DB_URL")
        or os.environ.get("DATABASE_URL")
        or "sqlite:///./certinexus.db"
    )

    # JWT Authentication
    JWT_SECRET: str = os.environ.get("JWT_SECRET", "certinexus-secure-jwt-secret-key-2026")
    JWT_REFRESH_SECRET: str = os.environ.get("JWT_REFRESH_SECRET", "certinexus-refresh-secret-key-2026")
    JWT_ALGORITHM: str = os.environ.get("JWT_ALGORITHM", "HS256")
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.environ.get("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = int(os.environ.get("JWT_REFRESH_TOKEN_EXPIRE_DAYS", "7"))

    # File Storage (supabase | local)
    STORAGE_TYPE: str = os.environ.get("STORAGE_TYPE", "supabase" if SUPABASE_URL else "local")
    STORAGE_PATH: str = os.environ.get("STORAGE_PATH", "./storage/uploads")
    SUPABASE_DOCS_BUCKET: str = os.environ.get("SUPABASE_DOCS_BUCKET", "student-documents")
    SUPABASE_REPORTS_BUCKET: str = os.environ.get("SUPABASE_REPORTS_BUCKET", "generated-reports")
    SUPABASE_RESUMES_BUCKET: str = os.environ.get("SUPABASE_RESUMES_BUCKET", "generated-resumes")

    # CORS
    CORS_ORIGINS: List[str] = [
        origin.strip()
        for origin in os.environ.get(
            "CORS_ORIGINS",
            "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,http://127.0.0.1:3000",
        ).split(",")
        if origin.strip()
    ]

    # Server
    HOST: str = os.environ.get("HOST", "0.0.0.0")
    PORT: int = int(os.environ.get("PORT", "8000"))
    DEBUG: bool = os.environ.get("DEBUG", "true").lower() in ("true", "1", "yes")

    # ML Confidence Thresholds
    HIGH_CONFIDENCE_THRESHOLD: float = float(os.environ.get("HIGH_CONFIDENCE_THRESHOLD", "0.80"))
    LOW_CONFIDENCE_THRESHOLD: float = float(os.environ.get("LOW_CONFIDENCE_THRESHOLD", "0.50"))

    @property
    def is_supabase_configured(self) -> bool:
        """Return True when Supabase PostgreSQL & API credentials are configured."""
        return bool(self.SUPABASE_URL and self.SUPABASE_SECRET_KEY and "postgresql" in self.DATABASE_URL)


settings = Settings()
