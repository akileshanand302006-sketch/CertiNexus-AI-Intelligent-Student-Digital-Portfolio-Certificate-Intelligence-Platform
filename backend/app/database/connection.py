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
    """Ensure SQLAlchemy metadata tables exist (safe no-op when already applied via migrations)."""
    from app.models import ai_assistant, certificate, resume, user  # noqa: F401 — register ORM metadata

    Base.metadata.create_all(bind=engine)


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
