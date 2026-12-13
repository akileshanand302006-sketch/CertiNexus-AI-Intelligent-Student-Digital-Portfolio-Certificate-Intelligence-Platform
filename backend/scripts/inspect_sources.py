"""
CertiNexus AI — Source Database & Storage Inspector (Phase 1 Audit)
Inspects any configured MongoDB Atlas database, local SQLite databases,
and local file storage directories, outputting a detailed inventory and schema report.
"""

from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parents[2]
BACKUP_DIR = ROOT / "backend" / "backups"
SQLITE_SOURCES = [
    ("root_sqlite", ROOT / "certinexus.db"),
    ("backend_sqlite", ROOT / "backend" / "certinexus.db"),
]
STORAGE_DIRS = [
    ("root_uploads", ROOT / "storage" / "uploads"),
    ("backend_uploads", ROOT / "backend" / "storage" / "uploads"),
    ("backend_storage_root", ROOT / "backend" / "storage"),
]


def _load_dotenv_keys() -> Dict[str, str]:
    env_file = ROOT / ".env"
    data: Dict[str, str] = {}
    if not env_file.exists():
        return data
    for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        data[k.strip()] = v.strip()
    return data


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def inspect_sqlite(name: str, db_path: Path) -> Dict[str, Any]:
    if not db_path.exists():
        return {"source": name, "path": str(db_path), "exists": False, "tables": {}}

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    tables = [row[0] for row in cur.fetchall()]

    table_info: Dict[str, Any] = {}
    for tbl in tables:
        cur.execute(f'SELECT COUNT(*) FROM "{tbl}"')
        count = cur.fetchone()[0]
        cur.execute(f'PRAGMA table_info("{tbl}")')
        cols = [{"name": r[1], "type": r[2], "notnull": bool(r[3]), "pk": bool(r[5])} for r in cur.fetchall()]
        cur.execute(f'PRAGMA foreign_key_list("{tbl}")')
        fks = [{"from": r[3], "table": r[2], "to": r[4]} for r in cur.fetchall()]
        cur.execute(f'SELECT * FROM "{tbl}" LIMIT 3')
        sample_keys = [dict(r).keys() for r in cur.fetchall()]
        table_info[tbl] = {
            "row_count": count,
            "columns": cols,
            "foreign_keys": fks,
            "sample_field_count": len(sample_keys[0]) if sample_keys else 0,
        }

    # Summarize certificates -> file references without leaking PII
    file_refs: List[Dict[str, Any]] = []
    if "certificates" in tables:
        cur.execute("SELECT id, user_id, title, original_filename, file_path, file_type, file_size FROM certificates")
        for r in cur.fetchall():
            fp = r["file_path"] or ""
            fname = os.path.basename(fp)
            resolved = None
            for _, d in STORAGE_DIRS:
                cand = d / fname if fname else None
                if cand and cand.is_file():
                    resolved = str(cand)
                    break
            if not resolved and fp and os.path.isfile(fp):
                resolved = fp
            file_refs.append({
                "certificate_id": r["id"],
                "user_id": r["user_id"],
                "document_title": r["title"],
                "original_filename": r["original_filename"],
                "recorded_file_path": fp,
                "resolved_local_path": resolved,
                "file_type": r["file_type"],
                "file_size": r["file_size"],
            })

    conn.close()
    return {
        "source": name,
        "path": str(db_path),
        "exists": True,
        "size_bytes": db_path.stat().st_size,
        "tables": table_info,
        "certificate_files": file_refs,
    }


def inspect_mongodb(env_map: Dict[str, str]) -> Dict[str, Any]:
    uri = os.environ.get("MONGODB_URI") or env_map.get("MONGODB_URI", "")
    db_name = os.environ.get("MONGODB_DB_NAME") or env_map.get("MONGODB_DB_NAME", "certinexus_ai")
    if not uri:
        return {
            "configured": False,
            "database": db_name,
            "reason": "MONGODB_URI is not set in environment or .env",
            "collections": {},
        }
    try:
        from pymongo import MongoClient
        client = MongoClient(uri, serverSelectionTimeoutMS=5000)
        client.admin.command("ping")
        db = client[db_name]
        coll_names = sorted(db.list_collection_names())
        collections: Dict[str, Any] = {}
        for cname in coll_names:
            coll = db[cname]
            cnt = coll.count_documents({})
            indexes = list(coll.index_information().keys())
            sample = coll.find_one()
            fields = sorted(list(sample.keys())) if sample else []
            collections[cname] = {"count": cnt, "indexes": indexes, "fields": fields}
        client.close()
        return {"configured": True, "database": db_name, "collections": collections}
    except Exception as exc:
        return {"configured": True, "database": db_name, "error": f"{type(exc).__name__}: {exc}", "collections": {}}


def inspect_local_files() -> Dict[str, Any]:
    seen_paths = set()
    files: List[Dict[str, Any]] = []
    total_bytes = 0
    for label, sdir in STORAGE_DIRS:
        if not sdir.exists():
            continue
        for p in sorted(sdir.iterdir()):
            if p.is_file() and str(p.resolve()) not in seen_paths:
                seen_paths.add(str(p.resolve()))
                sz = p.stat().st_size
                total_bytes += sz
                files.append({
                    "bucket_source": label,
                    "filename": p.name,
                    "path": str(p),
                    "size_bytes": sz,
                    "sha256": _sha256_file(p),
                })
    return {"file_count": len(files), "total_bytes": total_bytes, "files": files}


def main() -> int:
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    env_map = _load_dotenv_keys()
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mongodb": inspect_mongodb(env_map),
        "sqlite_sources": [inspect_sqlite(name, path) for name, path in SQLITE_SOURCES],
        "local_storage": inspect_local_files(),
    }

    out_json = BACKUP_DIR / "SOURCE_AUDIT_REPORT.json"
    out_json.write_text(json.dumps(report, indent=2), encoding="utf-8")

    # Also write concise Markdown summary
    lines = [
        "# CertiNexus AI — Pre-Migration Source Audit",
        f"- Generated: `{report['generated_at']}`",
        f"- MongoDB configured: `{report['mongodb']['configured']}`",
        "",
        "## SQLite Data Sources",
    ]
    for src in report["sqlite_sources"]:
        lines.append(f"### `{src['source']}` (`{src['path']}`)")
        if not src["exists"]:
            lines.append("- Does not exist")
            continue
        lines.append(f"- Size: {src['size_bytes']} bytes")
        for tbl, info in src["tables"].items():
            lines.append(f"  - `{tbl}`: **{info['row_count']}** rows ({len(info['columns'])} cols)")
        for cf in src.get("certificate_files", []):
            lines.append(f"  - Certificate `{cf['certificate_id']}` -> `{cf['original_filename']}` (resolved: `{bool(cf['resolved_local_path'])}`)")

    lines.extend([
        "",
        "## Local Storage Files",
        f"- Total unique files: **{report['local_storage']['file_count']}** ({report['local_storage']['total_bytes']} bytes)",
    ])
    out_md = BACKUP_DIR / "SOURCE_AUDIT_REPORT.md"
    out_md.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"AUDIT_COMPLETE json={out_json} md={out_md}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
