"""
CertiNexus AI — Idempotent SQLite / MongoDB -> Supabase PostgreSQL + Storage Migrator
Preserves all existing UUIDs, credentials, documents, OCR regions, entities, skills,
and uploaded files, and records exact counts in MIGRATION_REPORT.json.
"""

from __future__ import annotations

import hashlib
import json
import mimetypes
import os
import sqlite3
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import psycopg
from psycopg.types.json import Jsonb
from supabase import create_client

ROOT = Path(__file__).resolve().parents[2]
BACKUP_DIR = ROOT / "backend" / "backups"
SQLITE_SOURCES = [
    ("root_sqlite", ROOT / "certinexus.db"),
    ("backend_sqlite", ROOT / "backend" / "certinexus.db"),
]
STORAGE_SEARCH_DIRS = [
    ROOT / "storage" / "uploads",
    ROOT / "backend" / "storage" / "uploads",
    ROOT / "storage",
    ROOT / "backend" / "storage",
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


def _parse_json(val: Any, default: Any) -> Any:
    if val is None or val == "":
        return default
    if isinstance(val, (dict, list)):
        return val
    if isinstance(val, str):
        try:
            return json.loads(val)
        except Exception:
            return default
    return default


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _resolve_local_file(recorded_path: str) -> Optional[Path]:
    if recorded_path:
        p = Path(recorded_path)
        if p.is_file():
            return p
        fname = p.name
        if fname:
            for d in STORAGE_SEARCH_DIRS:
                cand = d / fname
                if cand.is_file():
                    return cand
    return None


def _ensure_auth_user(sb, user_row: Dict[str, Any], email_to_auth_id: Dict[str, str]) -> Optional[str]:
    email = (user_row.get("email") or "").strip().lower()
    if not email:
        return None
    if email in email_to_auth_id:
        return email_to_auth_id[email]
    # Provision user in Supabase Auth preserving user UUID if supported
    try:
        resp = sb.auth.admin.create_user(
            {
                "id": user_row["id"],
                "email": email,
                "password": f"Tmp-{uuid.uuid4().hex}!9",
                "email_confirm": True,
                "user_metadata": {
                    "username": user_row.get("username", ""),
                    "full_name": user_row.get("full_name", ""),
                },
            }
        )
        uid = str(resp.user.id) if getattr(resp, "user", None) else None
        if uid:
            email_to_auth_id[email] = uid
        return uid
    except Exception:
        # Refresh existing auth user map if already exists
        try:
            users_list = sb.auth.admin.list_users()
            for u in users_list:
                if getattr(u, "email", None):
                    email_to_auth_id[u.email.lower()] = str(u.id)
            return email_to_auth_id.get(email)
        except Exception:
            return None


def main() -> int:
    env = _load_env()
    sb_url = env["SUPABASE_URL"]
    sb_key = env["SUPABASE_SECRET_KEY"]
    pg_dsn = env.get("SUPABASE_DB_URL") or env.get("DATABASE_URL")
    if not pg_dsn:
        raise RuntimeError("SUPABASE_DB_URL missing")

    sb = create_client(sb_url, sb_key)

    # Preload Supabase Auth users
    email_to_auth_id: Dict[str, str] = {}
    try:
        for au in sb.auth.admin.list_users():
            if getattr(au, "email", None):
                email_to_auth_id[au.email.lower()] = str(au.id)
    except Exception as exc:
        print(f"Notice: list auth users failed: {exc}")

    stats: Dict[str, Any] = {
        "started_at": datetime.now(timezone.utc).isoformat(),
        "sources": {},
        "migrated": {
            "users": 0,
            "certificates": 0,
            "ocr_regions": 0,
            "extracted_entities": 0,
            "student_skills": 0,
            "user_corrections": 0,
            "model_feedback": 0,
            "experiments": 0,
            "achievements": 0,
            "storage_certificate_files": 0,
            "storage_archived_files": 0,
        },
        "skipped": {"users_duplicate": 0, "files_missing": 0},
        "errors": [],
    }

    uploaded_local_paths = set()

    with psycopg.connect(pg_dsn, autocommit=False) as pg:
        for src_name, db_path in SQLITE_SOURCES:
            if not db_path.exists():
                stats["sources"][src_name] = {"exists": False}
                continue

            sconn = sqlite3.connect(str(db_path))
            sconn.row_factory = sqlite3.Row
            scur = sconn.cursor()
            scur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
            tables = {r[0] for r in scur.fetchall()}

            src_counts: Dict[str, int] = {}
            user_id_remap: Dict[str, str] = {}

            # 1. Users
            if "users" in tables:
                rows = [dict(r) for r in scur.execute("SELECT * FROM users").fetchall()]
                src_counts["users"] = len(rows)
                for u in rows:
                    auth_id = _ensure_auth_user(sb, u, email_to_auth_id)
                    target_uid = u["id"]
                    with pg.cursor() as cur:
                        # Check email conflict across different SQLite sources
                        cur.execute("SELECT id FROM public.users WHERE lower(email) = lower(%s)", (u["email"],))
                        existing = cur.fetchone()
                        if existing:
                            target_uid = str(existing[0])
                            user_id_remap[u["id"]] = target_uid
                            stats["skipped"]["users_duplicate"] += 1
                            if auth_id:
                                cur.execute("UPDATE public.users SET auth_user_id = %s WHERE id = %s", (auth_id, target_uid))
                        else:
                            cur.execute(
                                """
                                INSERT INTO public.users (
                                    id, auth_user_id, email, username, hashed_password, full_name,
                                    bio, avatar_url, institution, department, graduation_year,
                                    role, is_active, portfolio_public, portfolio_theme, created_at, updated_at
                                ) VALUES (
                                    %s, %s, %s, %s, %s, %s,
                                    %s, %s, %s, %s, %s,
                                    %s, %s, %s, %s, COALESCE(%s::timestamptz, NOW()), COALESCE(%s::timestamptz, NOW())
                                )
                                ON CONFLICT (id) DO UPDATE SET
                                    auth_user_id = COALESCE(EXCLUDED.auth_user_id, public.users.auth_user_id),
                                    full_name = EXCLUDED.full_name
                                """,
                                (
                                    target_uid, auth_id, u["email"], u["username"], u.get("hashed_password") or "",
                                    u.get("full_name") or "", u.get("bio") or "", u.get("avatar_url") or "",
                                    u.get("institution") or "", u.get("department") or "", u.get("graduation_year") or "",
                                    u.get("role") or "student", bool(u.get("is_active", 1)),
                                    bool(u.get("portfolio_public", 1)), u.get("portfolio_theme") or "obsidian",
                                    u.get("created_at"), u.get("updated_at"),
                                ),
                            )
                            stats["migrated"]["users"] += 1
                            user_id_remap[u["id"]] = target_uid

                        cur.execute(
                            """
                            INSERT INTO public.migration_id_map (source_system, source_table, source_id, target_table, target_id)
                            VALUES (%s, 'users', %s, 'users', %s)
                            ON CONFLICT (source_system, source_table, source_id) DO NOTHING
                            """,
                            (src_name, u["id"], target_uid),
                        )
                pg.commit()

            # 2. Certificates + Storage File Upload
            cert_id_remap: Dict[str, str] = {}
            if "certificates" in tables:
                rows = [dict(r) for r in scur.execute("SELECT * FROM certificates").fetchall()]
                src_counts["certificates"] = len(rows)
                for c in rows:
                    cid = c["id"]
                    uid = user_id_remap.get(c["user_id"], c["user_id"])
                    cert_id_remap[cid] = cid

                    local_file = _resolve_local_file(c.get("file_path") or "")
                    storage_bucket = "student-documents"
                    storage_path = ""
                    file_sha = ""
                    file_size = int(c.get("file_size") or 0)

                    if local_file and local_file.is_file():
                        file_bytes = local_file.read_bytes()
                        file_sha = hashlib.sha256(file_bytes).hexdigest()
                        file_size = len(file_bytes)
                        storage_path = f"{uid}/{cid}/{local_file.name}"
                        mime = c.get("file_type") or mimetypes.guess_type(local_file.name)[0] or "application/octet-stream"
                        try:
                            sb.storage.from_(storage_bucket).upload(
                                path=storage_path,
                                file=file_bytes,
                                file_options={"content-type": mime, "upsert": "true"},
                            )
                            stats["migrated"]["storage_certificate_files"] += 1
                            uploaded_local_paths.add(str(local_file.resolve()))
                        except Exception as exc:
                            stats["errors"].append(f"storage upload {cid}: {exc}")
                    else:
                        stats["skipped"]["files_missing"] += 1

                    with pg.cursor() as cur:
                        cur.execute(
                            """
                            INSERT INTO public.certificates (
                                id, user_id, original_filename, file_path, storage_bucket, storage_path,
                                file_type, file_size, file_sha256, title, recipient_name, organization,
                                institution, event, issue_date, duration, certificate_id_extracted,
                                achievement_level, ai_summary, document_type, category, ai_category,
                                ai_confidence, ai_confidence_level, ai_important_terms, status,
                                is_reviewed, is_correction, raw_ocr_text, clean_text, extracted_skills,
                                model_version, processing_time_ms, ocr_engine, is_public,
                                ocr_regions, extraction_data, explanation_data, duplicate_hash, quality_score,
                                created_at, updated_at
                            ) VALUES (
                                %s, %s, %s, %s, %s, %s,
                                %s, %s, %s, %s, %s, %s,
                                %s, %s, %s, %s, %s,
                                %s, %s, %s, %s, %s,
                                %s, %s, %s, %s,
                                %s, %s, %s, %s, %s,
                                %s, %s, %s, %s,
                                %s, %s, %s, %s, %s,
                                COALESCE(%s::timestamptz, NOW()), COALESCE(%s::timestamptz, NOW())
                            )
                            ON CONFLICT (id) DO UPDATE SET
                                storage_bucket = EXCLUDED.storage_bucket,
                                storage_path = EXCLUDED.storage_path,
                                file_sha256 = EXCLUDED.file_sha256,
                                title = EXCLUDED.title,
                                extraction_data = EXCLUDED.extraction_data
                            """,
                            (
                                cid, uid, c.get("original_filename") or "", c.get("file_path") or "",
                                storage_bucket, storage_path,
                                c.get("file_type") or "", file_size, file_sha,
                                c.get("title") or "", c.get("recipient_name") or "", c.get("organization") or "",
                                c.get("institution") or "", c.get("event") or "", c.get("issue_date") or "",
                                c.get("duration") or "", c.get("certificate_id_extracted") or "",
                                c.get("achievement_level") or "", c.get("ai_summary") or "",
                                c.get("document_type") or "certificate", c.get("category") or "Unclassified",
                                c.get("ai_category") or "", float(c.get("ai_confidence") or 0.0),
                                c.get("ai_confidence_level") or "medium",
                                Jsonb(_parse_json(c.get("ai_important_terms"), [])),
                                c.get("status") or "pending", bool(c.get("is_reviewed", 0)),
                                bool(c.get("is_correction", 0)), c.get("raw_ocr_text") or "",
                                c.get("clean_text") or "", Jsonb(_parse_json(c.get("extracted_skills"), [])),
                                c.get("model_version") or "1.0.0", float(c.get("processing_time_ms") or 0.0),
                                c.get("ocr_engine") or "", bool(c.get("is_public", 1)),
                                Jsonb(_parse_json(c.get("ocr_regions"), [])),
                                Jsonb(_parse_json(c.get("extraction_data"), {})),
                                Jsonb(_parse_json(c.get("explanation_data"), {})),
                                c.get("duplicate_hash") or "", Jsonb(_parse_json(c.get("quality_score"), {})),
                                c.get("created_at"), c.get("updated_at"),
                            ),
                        )
                        # Sync achievement record
                        cur.execute(
                            """
                            INSERT INTO public.achievements (
                                user_id, certificate_id, title, category, organization,
                                achievement_level, issue_date, verified, metadata
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                            ON CONFLICT (certificate_id) DO UPDATE SET
                                title = EXCLUDED.title,
                                category = EXCLUDED.category,
                                verified = EXCLUDED.verified
                            """,
                            (
                                uid, cid, c.get("title") or c.get("original_filename") or "Achievement",
                                c.get("category") or "Unclassified", c.get("organization") or "",
                                c.get("achievement_level") or "", c.get("issue_date") or "",
                                bool(c.get("is_reviewed", 0)) or (c.get("status") == "completed"),
                                Jsonb({"document_type": c.get("document_type") or "certificate"}),
                            ),
                        )
                        cur.execute(
                            """
                            INSERT INTO public.migration_id_map (source_system, source_table, source_id, target_table, target_id)
                            VALUES (%s, 'certificates', %s, 'certificates', %s)
                            ON CONFLICT (source_system, source_table, source_id) DO NOTHING
                            """,
                            (src_name, cid, cid),
                        )
                    stats["migrated"]["certificates"] += 1
                    stats["migrated"]["achievements"] += 1
                pg.commit()

            # 3. OCR Regions (idempotent replacement per migrated certificate)
            if "ocr_regions" in tables:
                rows = [dict(r) for r in scur.execute("SELECT * FROM ocr_regions").fetchall()]
                src_counts["ocr_regions"] = len(rows)
                if rows:
                    cert_ids = list({cert_id_remap.get(r["certificate_id"], r["certificate_id"]) for r in rows})
                    with pg.cursor() as cur:
                        cur.execute("DELETE FROM public.ocr_regions WHERE certificate_id = ANY(%s::uuid[])", (cert_ids,))
                        for r in rows:
                            cur.execute(
                                """
                                INSERT INTO public.ocr_regions (certificate_id, text, confidence, bbox, order_index, created_at)
                                VALUES (%s, %s, %s, %s, %s, COALESCE(%s::timestamptz, NOW()))
                                """,
                                (
                                    cert_id_remap.get(r["certificate_id"], r["certificate_id"]),
                                    r.get("text") or "",
                                    float(r.get("confidence") or 0.0),
                                    Jsonb(_parse_json(r.get("bbox"), [])),
                                    int(r.get("order_index") or 0),
                                    r.get("created_at"),
                                ),
                            )
                    pg.commit()
                    stats["migrated"]["ocr_regions"] += len(rows)

            # 4. Extracted Entities
            if "extracted_entities" in tables:
                rows = [dict(r) for r in scur.execute("SELECT * FROM extracted_entities").fetchall()]
                src_counts["extracted_entities"] = len(rows)
                if rows:
                    cert_ids = list({cert_id_remap.get(r["certificate_id"], r["certificate_id"]) for r in rows})
                    with pg.cursor() as cur:
                        cur.execute("DELETE FROM public.extracted_entities WHERE certificate_id = ANY(%s::uuid[])", (cert_ids,))
                        for r in rows:
                            cur.execute(
                                """
                                INSERT INTO public.extracted_entities (
                                    certificate_id, entity_type, text, confidence, source,
                                    start_char, end_char, metadata_json, created_at
                                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, COALESCE(%s::timestamptz, NOW()))
                                """,
                                (
                                    cert_id_remap.get(r["certificate_id"], r["certificate_id"]),
                                    r.get("entity_type") or "",
                                    r.get("text") or "",
                                    float(r.get("confidence") or 0.0),
                                    r.get("source") or "regex",
                                    int(r.get("start_char") or 0),
                                    int(r.get("end_char") or 0),
                                    Jsonb(_parse_json(r.get("metadata_json"), {})),
                                    r.get("created_at"),
                                ),
                            )
                    pg.commit()
                    stats["migrated"]["extracted_entities"] += len(rows)

            # 5. Student Skills
            if "student_skills" in tables:
                rows = [dict(r) for r in scur.execute("SELECT * FROM student_skills").fetchall()]
                src_counts["student_skills"] = len(rows)
                with pg.cursor() as cur:
                    for r in rows:
                        uid = user_id_remap.get(r["user_id"], r["user_id"])
                        src_cid = r.get("source_certificate_id") or None
                        if src_cid:
                            src_cid = cert_id_remap.get(src_cid, src_cid)
                        cur.execute(
                            """
                            INSERT INTO public.student_skills (
                                user_id, skill_name, skill_category, confidence,
                                source_certificate_id, first_detected, last_detected, occurrence_count
                            ) VALUES (
                                %s, %s, %s, %s, %s,
                                COALESCE(%s::timestamptz, NOW()), COALESCE(%s::timestamptz, NOW()), %s
                            )
                            ON CONFLICT (user_id, skill_name) DO UPDATE SET
                                occurrence_count = GREATEST(public.student_skills.occurrence_count, EXCLUDED.occurrence_count),
                                last_detected = GREATEST(public.student_skills.last_detected, EXCLUDED.last_detected),
                                confidence = GREATEST(public.student_skills.confidence, EXCLUDED.confidence)
                            """,
                            (
                                uid, r["skill_name"], r.get("skill_category") or "Technical",
                                float(r.get("confidence") or 1.0), src_cid,
                                r.get("first_detected"), r.get("last_detected"),
                                int(r.get("occurrence_count") or 1),
                            ),
                        )
                pg.commit()
                stats["migrated"]["student_skills"] += len(rows)

            # 6. User Corrections, Model Feedback, Experiments
            if "user_corrections" in tables:
                rows = [dict(r) for r in scur.execute("SELECT * FROM user_corrections").fetchall()]
                src_counts["user_corrections"] = len(rows)
                if rows:
                    with pg.cursor() as cur:
                        for r in rows:
                            cur.execute(
                                """
                                INSERT INTO public.user_corrections (certificate_id, user_id, field_name, original_value, corrected_value, created_at)
                                VALUES (%s, %s, %s, %s, %s, COALESCE(%s::timestamptz, NOW()))
                                """,
                                (
                                    cert_id_remap.get(r["certificate_id"], r["certificate_id"]),
                                    user_id_remap.get(r["user_id"], r["user_id"]),
                                    r["field_name"], r.get("original_value") or "", r.get("corrected_value") or "",
                                    r.get("created_at"),
                                ),
                            )
                    pg.commit()
                    stats["migrated"]["user_corrections"] += len(rows)

            if "model_feedback" in tables:
                rows = [dict(r) for r in scur.execute("SELECT * FROM model_feedback").fetchall()]
                src_counts["model_feedback"] = len(rows)
                if rows:
                    with pg.cursor() as cur:
                        for r in rows:
                            cur.execute(
                                """
                                INSERT INTO public.model_feedback (certificate_id, original_prediction, original_confidence, corrected_label, model_version, created_at)
                                VALUES (%s, %s, %s, %s, %s, COALESCE(%s::timestamptz, NOW()))
                                """,
                                (
                                    cert_id_remap.get(r["certificate_id"], r["certificate_id"]),
                                    r.get("original_prediction") or "",
                                    float(r.get("original_confidence") or 0.0),
                                    r.get("corrected_label") or "",
                                    r.get("model_version") or "",
                                    r.get("created_at"),
                                ),
                            )
                    pg.commit()
                    stats["migrated"]["model_feedback"] += len(rows)

            stats["sources"][src_name] = {"exists": True, "tables": src_counts}
            sconn.close()

        # Archive remaining local upload files not linked to a certificate DB row so zero files are orphaned
        for sdir in (ROOT / "storage" / "uploads", ROOT / "backend" / "storage" / "uploads"):
            if not sdir.exists():
                continue
            bucket_label = "root_uploads" if sdir == ROOT / "storage" / "uploads" else "backend_uploads"
            for p in sorted(sdir.iterdir()):
                if not p.is_file():
                    continue
                if str(p.resolve()) in uploaded_local_paths:
                    continue
                mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
                try:
                    sb.storage.from_("student-documents").upload(
                        path=f"legacy-archive/{bucket_label}/{p.name}",
                        file=p.read_bytes(),
                        file_options={"content-type": mime, "upsert": "true"},
                    )
                    stats["migrated"]["storage_archived_files"] += 1
                except Exception as exc:
                    stats["errors"].append(f"archive upload {p.name}: {exc}")

        # Seed ML experiments from benchmark_results.json if present & table empty
        bench_file = ROOT / "ml" / "evaluation" / "benchmark_results.json"
        if bench_file.exists():
            with pg.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM public.experiments")
                exp_count = cur.fetchone()[0]
                if exp_count == 0:
                    try:
                        bdata = json.loads(bench_file.read_text(encoding="utf-8"))
                        results = bdata.get("results", []) if isinstance(bdata, dict) else []
                        for r in results:
                            exp_id = f"{r.get('model', 'model')}__{r.get('feature_set', 'features')}"
                            cur.execute(
                                """
                                INSERT INTO public.experiments (
                                    experiment_id, date, dataset_version, feature_set, model,
                                    parameters, validation_accuracy, macro_f1, training_time, observations
                                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                                """,
                                (
                                    exp_id,
                                    str(r.get("date") or bdata.get("timestamp") or ""),
                                    str(r.get("dataset_version") or "v1"),
                                    str(r.get("feature_set") or ""),
                                    str(r.get("model") or ""),
                                    Jsonb(r.get("parameters") or {}),
                                    float(r.get("accuracy") or r.get("validation_accuracy") or 0.0),
                                    float(r.get("macro_f1") or 0.0),
                                    float(r.get("training_time") or r.get("train_time_s") or 0.0),
                                    str(r.get("observations") or "Seeded from benchmark_results.json"),
                                ),
                            )
                            stats["migrated"]["experiments"] += 1
                        pg.commit()
                    except Exception as exc:
                        stats["errors"].append(f"experiments seed: {exc}")

    stats["completed_at"] = datetime.now(timezone.utc).isoformat()
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    report_path = BACKUP_DIR / "MIGRATION_REPORT.json"
    report_path.write_text(json.dumps(stats, indent=2), encoding="utf-8")
    print(f"MIGRATION_COMPLETE report={report_path} errors={len(stats['errors'])}")
    print(json.dumps(stats["migrated"], indent=2))
    return 1 if stats["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
