"""
CertiNexus AI — Apply Versioned Supabase PostgreSQL Migrations
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
import psycopg

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS_DIR = ROOT / "backend" / "migrations"


def _get_db_url() -> str:
    url = os.environ.get("SUPABASE_DB_URL") or os.environ.get("DATABASE_URL") or ""
    if not url:
        env_file = ROOT / ".env"
        if env_file.exists():
            for ln in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
                if ln.startswith("SUPABASE_DB_URL="):
                    url = ln.split("=", 1)[1].strip()
                    break
                if ln.startswith("DATABASE_URL=") and not url:
                    url = ln.split("=", 1)[1].strip()
    if not url or not url.startswith("postgresql"):
        raise RuntimeError("SUPABASE_DB_URL is not configured with a PostgreSQL DSN.")
    return url


def main() -> int:
    dsn = _get_db_url()
    sql_files = sorted(MIGRATIONS_DIR.glob("*.sql"))
    if not sql_files:
        print("NO_MIGRATION_FILES")
        return 1

    with psycopg.connect(dsn, autocommit=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS public.schema_migrations (
                    version TEXT PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            cur.execute("ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY")
        conn.commit()

        for sql_file in sql_files:
            sql_text = sql_file.read_text(encoding="utf-8")
            with conn.cursor() as cur:
                cur.execute(sql_text)
                cur.execute(
                    "INSERT INTO public.schema_migrations (version) VALUES (%s) "
                    "ON CONFLICT (version) DO UPDATE SET applied_at = NOW()",
                    (sql_file.name,),
                )
            conn.commit()
            print(f"APPLIED {sql_file.name}")

        # Verify tables & RLS
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT tablename, rowsecurity
                FROM pg_tables
                WHERE schemaname = 'public'
                ORDER BY tablename
                """
            )
            rows = cur.fetchall()
            print(f"PUBLIC_TABLES={len(rows)} ALL_RLS_ENABLED={all(r[1] for r in rows)}")
            for tbl, rls in rows:
                print(f"  - {tbl}: rls={rls}")

            cur.execute("SELECT id, public FROM storage.buckets ORDER BY id")
            buckets = cur.fetchall()
            print(f"STORAGE_BUCKETS={len(buckets)}: {[(b[0], b[1]) for b in buckets]}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
