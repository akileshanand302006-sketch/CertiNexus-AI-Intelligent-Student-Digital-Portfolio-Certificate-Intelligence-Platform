"""
CertiNexus AI — Pre-Migration Full Backup Utility
Creates a timestamped, read-only backup of:
  - Any configured MongoDB Atlas collections (JSON)
  - All local SQLite database files (.db copy + JSON export per table)
  - All local storage upload files with SHA-256 manifest
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parents[2]
BACKUP_ROOT = ROOT / "backend" / "backups"
SQLITE_SOURCES = [
    ("root_sqlite", ROOT / "certinexus.db"),
    ("backend_sqlite", ROOT / "backend" / "certinexus.db"),
]
STORAGE_DIRS = [
    ("root_uploads", ROOT / "storage" / "uploads"),
    ("backend_uploads", ROOT / "backend" / "storage" / "uploads"),
]


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _export_sqlite(name: str, db_path: Path, dest_dir: Path) -> Dict[str, Any]:
    if not db_path.exists():
        return {"source": name, "exists": False, "tables": {}}

    src_dir = dest_dir / name
    src_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(db_path, src_dir / db_path.name)

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    tables = [row[0] for row in cur.fetchall()]

    summary: Dict[str, int] = {}
    for tbl in tables:
        cur.execute(f'SELECT * FROM "{tbl}"')
        rows = [dict(r) for r in cur.fetchall()]
        summary[tbl] = len(rows)
        (src_dir / f"{tbl}.json").write_text(json.dumps(rows, indent=2, default=str), encoding="utf-8")

    conn.close()
    return {"source": name, "exists": True, "db_copy": str(src_dir / db_path.name), "tables": summary}


def _export_mongodb(dest_dir: Path) -> Dict[str, Any]:
    env_file = ROOT / ".env"
    env_uri = os.environ.get("MONGODB_URI", "")
    env_db = os.environ.get("MONGODB_DB_NAME", "certinexus_ai")
    if not env_uri and env_file.exists():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith("MONGODB_URI="):
                env_uri = line.split("=", 1)[1].strip()
            elif line.startswith("MONGODB_DB_NAME="):
                env_db = line.split("=", 1)[1].strip()
    if not env_uri:
        return {"configured": False, "collections": {}}

    try:
        from bson import json_util
        from pymongo import MongoClient

        client = MongoClient(env_uri, serverSelectionTimeoutMS=5000)
        client.admin.command("ping")
        db = client[env_db]
        mongo_dir = dest_dir / "mongodb"
        mongo_dir.mkdir(parents=True, exist_ok=True)
        collections: Dict[str, int] = {}
        for cname in sorted(db.list_collection_names()):
            docs = list(db[cname].find({}))
            collections[cname] = len(docs)
            (mongo_dir / f"{cname}.json").write_text(json_util.dumps(docs, indent=2), encoding="utf-8")
        client.close()
        return {"configured": True, "collections": collections}
    except Exception as exc:
        return {"configured": True, "error": f"{type(exc).__name__}: {exc}", "collections": {}}


def _backup_storage(dest_dir: Path) -> Dict[str, Any]:
    files_dir = dest_dir / "files"
    files_dir.mkdir(parents=True, exist_ok=True)
    manifest: List[Dict[str, Any]] = []
    seen = set()

    for label, sdir in STORAGE_DIRS:
        if not sdir.exists():
            continue
        target_sub = files_dir / label
        target_sub.mkdir(parents=True, exist_ok=True)
        for p in sorted(sdir.iterdir()):
            if p.is_file():
                dst = target_sub / p.name
                shutil.copy2(p, dst)
                manifest.append({
                    "source_bucket": label,
                    "filename": p.name,
                    "original_path": str(p),
                    "backup_path": str(dst),
                    "size_bytes": p.stat().st_size,
                    "sha256": _sha256_file(p),
                })
                seen.add(str(p.resolve()))
    return {"copied_files": len(manifest), "unique_sources": len(seen), "manifest": manifest}


def main() -> int:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    dest_dir = BACKUP_ROOT / f"pre_supabase_{stamp}"
    dest_dir.mkdir(parents=True, exist_ok=True)

    summary = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "backup_dir": str(dest_dir),
        "mongodb": _export_mongodb(dest_dir),
        "sqlite": [_export_sqlite(name, path, dest_dir) for name, path in SQLITE_SOURCES],
        "storage": _backup_storage(dest_dir),
    }
    (dest_dir / "BACKUP_MANIFEST.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"BACKUP_COMPLETE dir={dest_dir} sqlite_sources={len(summary['sqlite'])} files={summary['storage']['copied_files']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
