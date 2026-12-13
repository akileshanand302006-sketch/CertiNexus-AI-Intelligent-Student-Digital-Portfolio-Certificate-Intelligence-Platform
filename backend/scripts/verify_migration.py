"""
CertiNexus AI — Post-Migration Integrity & RLS Verification Script
Checks:
  1. Source SQLite totals vs Supabase PostgreSQL row counts
  2. Foreign key & orphan integrity
  3. SHA-256 verification of uploaded files in Supabase Storage
  4. RLS enforcement check using simulated `authenticated` role & `auth.uid()`
"""

from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import sys
from pathlib import Path
from typing import Any, Dict

import psycopg
from supabase import create_client

ROOT = Path(__file__).resolve().parents[2]
BACKUP_DIR = ROOT / "backend" / "backups"
SQLITE_SOURCES = [
    ROOT / "certinexus.db",
    ROOT / "backend" / "certinexus.db",
]


def _load_env() -> Dict[str, str]:
    env_file = ROOT / ".env"
    data: Dict[str, str] = {}
    if env_file.exists():
        for ln in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            ln = ln.strip()
            if ln and not ln.startswith("#") and "=" in ln:
                k, v = ln.split("=", 1)
                data[k.strip()] = v.strip()
    for k in ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_DB_URL", "DATABASE_URL"):
        if os.environ.get(k):
            data[k] = os.environ[k]
    return data


def main() -> int:
    env = _load_env()
    sb = create_client(env["SUPABASE_URL"], env["SUPABASE_SECRET_KEY"])
    pg_dsn = env.get("SUPABASE_DB_URL") or env.get("DATABASE_URL")

    # Compute expected totals across SQLite sources
    expected = {
        "users": 0,
        "certificates": 0,
        "ocr_regions": 0,
        "extracted_entities": 0,
        "student_skills": 0,
    }
    for p in SQLITE_SOURCES:
        if not p.exists():
            continue
        conn = sqlite3.connect(str(p))
        cur = conn.cursor()
        tbls = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        for k in expected:
            if k in tbls:
                expected[k] += cur.execute(f"SELECT COUNT(*) FROM {k}").fetchone()[0]
        conn.close()

    results: Dict[str, Any] = {"expected_source_totals": expected, "supabase_counts": {}, "checks": {}, "passed": True}

    with psycopg.connect(pg_dsn) as pg:
        with pg.cursor() as cur:
            for tbl in ("users", "certificates", "ocr_regions", "extracted_entities", "student_skills", "achievements", "experiments"):
                cur.execute(f"SELECT COUNT(*) FROM public.{tbl}")
                results["supabase_counts"][tbl] = cur.fetchone()[0]

            # 1. Verify row counts match >= expected
            counts_ok = all(results["supabase_counts"][k] >= expected[k] for k in expected)
            results["checks"]["row_counts_preserved"] = counts_ok

            # 2. Verify zero orphan certificates/skills
            cur.execute("SELECT COUNT(*) FROM public.certificates c LEFT JOIN public.users u ON u.id = c.user_id WHERE u.id IS NULL")
            orphan_certs = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM public.student_skills s LEFT JOIN public.users u ON u.id = s.user_id WHERE u.id IS NULL")
            orphan_skills = cur.fetchone()[0]
            results["checks"]["zero_orphans"] = (orphan_certs == 0 and orphan_skills == 0)

            # 3. Verify Storage files match recorded SHA-256 & signed URL generation
            cur.execute("SELECT id, storage_bucket, storage_path, file_sha256 FROM public.certificates WHERE storage_path <> ''")
            cert_files = cur.fetchall()
            storage_verified = 0
            for cid, bucket, path, expected_sha in cert_files:
                blob = sb.storage.from_(bucket).download(path)
                actual_sha = hashlib.sha256(blob).hexdigest()
                signed = sb.storage.from_(bucket).create_signed_url(path, 60)
                if actual_sha == expected_sha and signed.get("signedURL"):
                    storage_verified += 1
            results["checks"]["storage_checksums_and_signed_urls"] = (storage_verified == len(cert_files) and len(cert_files) == expected["certificates"])
            results["checks"]["storage_verified_files"] = f"{storage_verified}/{len(cert_files)}"

            # 4. Verify RLS cross-user isolation under `SET LOCAL ROLE authenticated`
            cur.execute("SELECT id FROM public.users ORDER BY created_at LIMIT 2")
            user_ids = [str(r[0]) for r in cur.fetchall()]
            rls_ok = False
            if len(user_ids) >= 2:
                u1, u2 = user_ids[0], user_ids[1]
                cur.execute("BEGIN")
                cur.execute("SET LOCAL ROLE authenticated")
                cur.execute("SELECT set_config('request.jwt.claims', %s, true)", (json.dumps({"sub": u1, "role": "authenticated"}),))
                cur.execute("SELECT COUNT(DISTINCT user_id) FROM public.certificates")
                distinct_owners = cur.fetchone()[0]
                cur.execute("SELECT COUNT(*) FROM public.certificates WHERE user_id = %s", (u2,))
                other_visible = cur.fetchone()[0]
                cur.execute("ROLLBACK")
                rls_ok = (distinct_owners == 1 and other_visible == 0)
            results["checks"]["rls_cross_user_isolation"] = rls_ok

    results["passed"] = all(bool(v) for k, v in results["checks"].items() if isinstance(v, bool))
    out_file = BACKUP_DIR / "MIGRATION_VERIFICATION.json"
    out_file.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))
    return 0 if results["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
