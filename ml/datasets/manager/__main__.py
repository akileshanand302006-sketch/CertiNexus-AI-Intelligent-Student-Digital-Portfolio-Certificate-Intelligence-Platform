"""
CertiNexus AI — Dataset Manager CLI Entrypoint

Commands:
  python -m ml.datasets.manager verify [--keys ...] [--no-builder]
  python -m ml.datasets.manager plan [--keys ...]
  python -m ml.datasets.manager download [--keys ...] [--limit N] [--eval-limit N]
  python -m ml.datasets.manager validate
  python -m ml.datasets.manager report
  python -m ml.datasets.manager cleanup [--include-cache] [--purge-archives]
"""

from __future__ import annotations

import argparse
import json
import os
import sys

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ml.datasets.manager.cleanup import run_safe_cleanup
from ml.datasets.manager.dataset_registry import get_planned_allocation_summary
from ml.datasets.manager.download_manager import DatasetDownloadManager
from ml.datasets.manager.source_verifier import DatasetSourceVerifier
from ml.datasets.manager.storage_manager import DatasetStorageManager
from ml.datasets.reports.dataset_report import generate_all_dataset_reports


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m ml.datasets.manager", description="CertiNexus Dataset Management CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_ver = sub.add_parser("verify", help="Verify all dataset candidates live before downloading")
    p_ver.add_argument("--keys", nargs="*", help="Subset of dataset keys to verify")
    p_ver.add_argument("--no-builder", action="store_true", help="Skip datasets.load_dataset_builder metadata probe")

    p_plan = sub.add_parser("plan", help="Produce pre-download storage allocation plan")
    p_plan.add_argument("--keys", nargs="*", help="Subset of dataset keys")

    p_dl = sub.add_parser("download", help="Download & normalize verified datasets within 40 GB ceiling")
    p_dl.add_argument("--keys", nargs="*", help="Specific dataset keys to download")
    p_dl.add_argument("--limit", type=int, default=None, help="Override train sample cap per dataset")
    p_dl.add_argument("--eval-limit", type=int, default=None, help="Override eval sample cap per dataset")

    sub.add_parser("validate", help="Validate image integrity, bounding boxes, and canonical schemas")
    sub.add_parser("report", help="Generate storage & dataset verification reports (JSON + Markdown)")

    p_clean = sub.add_parser("cleanup", help="Safely remove temp downloads & rebuildable caches")
    p_clean.add_argument("--include-cache", action="store_true", help="Also clear .pytest_cache")
    p_clean.add_argument("--purge-archives", action="store_true", help="Remove raw .zip/.tar/.part archives in raw dir")

    args = parser.parse_args(argv)
    storage = DatasetStorageManager(root_dir=PROJECT_ROOT)

    if args.command == "verify":
        rep = DatasetSourceVerifier.verify_all(PROJECT_ROOT, keys=args.keys, probe_builder=not args.no_builder)
        print(json.dumps(rep, indent=2))
    elif args.command == "plan":
        mgr = DatasetDownloadManager(root_dir=PROJECT_ROOT)
        plan = {
            "planned_allocation": get_planned_allocation_summary(),
            "live_gate_plan": mgr.plan_downloads(keys=args.keys),
        }
        print(json.dumps(plan, indent=2))
    elif args.command == "download":
        mgr = DatasetDownloadManager(root_dir=PROJECT_ROOT)
        res = mgr.download_all(keys=args.keys, train_limit=args.limit, eval_limit=args.eval_limit)
        print(json.dumps(res, indent=2))
    elif args.command == "validate":
        mgr = DatasetDownloadManager(root_dir=PROJECT_ROOT)
        res = mgr.validate_all()
        print(json.dumps(res, indent=2))
    elif args.command == "report":
        res = generate_all_dataset_reports(PROJECT_ROOT)
        print(json.dumps(res, indent=2))
    elif args.command == "cleanup":
        res = run_safe_cleanup(
            root_dir=PROJECT_ROOT,
            include_rebuildable_cache=args.include_cache,
            purge_raw_archives_only=args.purge_archives,
        )
        print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
