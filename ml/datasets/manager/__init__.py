"""
CertiNexus AI — Dataset Manager Package Exports
"""

from ml.datasets.manager.storage_manager import DatasetStorageManager
from ml.datasets.manager.dataset_registry import APPROVED_DATASETS, get_planned_allocation_summary
from ml.datasets.manager.source_verifier import DatasetSourceVerifier
from ml.datasets.manager.download_manager import DatasetDownloadManager
from ml.datasets.manager.integrity_checker import IntegrityChecker
from ml.datasets.manager.deduplication import DeduplicationEngine
from ml.datasets.manager.cleanup import run_safe_cleanup

__all__ = [
    "DatasetStorageManager",
    "APPROVED_DATASETS",
    "get_planned_allocation_summary",
    "DatasetSourceVerifier",
    "DatasetDownloadManager",
    "IntegrityChecker",
    "DeduplicationEngine",
    "run_safe_cleanup",
]
