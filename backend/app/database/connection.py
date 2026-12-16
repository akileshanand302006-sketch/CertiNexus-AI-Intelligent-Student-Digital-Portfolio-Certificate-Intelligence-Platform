"""
CertiNexus AI — Database Connection

SQLAlchemy engine, session factory, and health check targeting Supabase PostgreSQL
(with SQLite compatibility preserved strictly for isolated offline/unit tests).
"""

from __future__ import annotations

from typing import Any, Dict

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


def _normalize_sqlalchemy_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


DATABASE_URL = _normalize_sqlalchemy_url(settings.DATABASE_URL)
IS_SQLITE = DATABASE_URL.startswith("sqlite")

if IS_SQLITE:
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},
        echo=False,
    )
else:
    engine = create_engine(
        DATABASE_URL,
        connect_args={
            "keepalives": 1,
            "keepalives_idle": 30,
            "keepalives_interval": 10,
            "keepalives_count": 5,
            "prepare_threshold": None,
        },
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=10,
        pool_recycle=120,
        echo=False,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    """Dependency: yield a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def create_tables():
    """Ensure SQLAlchemy metadata tables and v3 columns exist cleanly on SQLite & PostgreSQL."""
    from app.models import ai_assistant, certificate, resume, user  # noqa: F401 — register ORM metadata

    Base.metadata.create_all(bind=engine)
    try:
        with engine.begin() as conn:
            dialect = engine.dialect.name
            if dialect == "postgresql":
                conn.execute(text("ALTER TABLE public.generated_reports ADD COLUMN IF NOT EXISTS report_sha256 VARCHAR(64) DEFAULT ''"))
                conn.execute(text("ALTER TABLE public.generated_reports ADD COLUMN IF NOT EXISTS report_version VARCHAR(32) DEFAULT '3.0.0'"))
                conn.execute(text("ALTER TABLE public.generated_reports ADD COLUMN IF NOT EXISTS summary_json JSONB DEFAULT '{}'::jsonb"))
            elif dialect == "sqlite":
                cols = {row[1] for row in conn.execute(text("PRAGMA table_info(generated_reports)")).fetchall()}
                if "report_sha256" not in cols:
                    conn.execute(text("ALTER TABLE generated_reports ADD COLUMN report_sha256 VARCHAR(64) DEFAULT ''"))
                if "report_version" not in cols:
                    conn.execute(text("ALTER TABLE generated_reports ADD COLUMN report_version VARCHAR(32) DEFAULT '3.0.0'"))
                if "summary_json" not in cols:
                    conn.execute(text("ALTER TABLE generated_reports ADD COLUMN summary_json JSON DEFAULT '{}'"))
    except Exception:
        pass


def check_database_health() -> Dict[str, Any]:
    """Verify PostgreSQL (or configured SQLAlchemy backend) connectivity without exposing secrets."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            dialect = engine.dialect.name
        return {
            "status": "healthy",
            "database": "supabase_postgresql" if dialect == "postgresql" else dialect,
            "database_name": "postgres" if dialect == "postgresql" else "sqlite",
        }
    except Exception as exc:
        return {
            "status": "degraded",
            "database": engine.dialect.name,
            "error": str(exc),
        }
