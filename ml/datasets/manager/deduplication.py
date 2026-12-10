"""
CertiNexus AI — Dataset Deduplication & Leakage Guard
Uses SHA-256 content hashes and ImageHash perceptual hashes (dHash) to detect
exact and near-duplicate samples prior to split assignment or redundant storage.
"""

from __future__ import annotations

import hashlib
import os
from typing import Any, Dict, List, Optional, Set, Tuple

import imagehash
from PIL import Image


class DeduplicationEngine:
    """Detects exact-hash and near-duplicate image/text samples."""

    def __init__(self, phash_hamming_threshold: int = 4):
        self.phash_hamming_threshold = phash_hamming_threshold
        self._seen_text_hashes: Set[str] = set()
        self._seen_file_hashes: Set[str] = set()
        self._seen_phashes: List[Tuple[str, imagehash.ImageHash]] = []

    @staticmethod
    def hash_text(text: str) -> str:
        norm = " ".join((text or "").lower().split())
        return hashlib.sha256(norm.encode("utf-8")).hexdigest()

    @staticmethod
    def compute_dhash(image_path: str) -> Optional[str]:
        if not image_path or not os.path.isfile(image_path):
            return None
        try:
            with Image.open(image_path) as img:
                return str(imagehash.dhash(img.convert("L")))
        except Exception:
            return None

    @staticmethod
    def compute_sha256(file_path: str) -> Optional[str]:
        if not file_path or not os.path.isfile(file_path):
            return None
        h = hashlib.sha256()
        with open(file_path, "rb") as f:
            while True:
                chunk = f.read(1024 * 1024)
                if not chunk:
                    break
                h.update(chunk)
        return h.hexdigest()

    def check_and_register(
        self,
        doc_id: str,
        image_path: Optional[str] = None,
        text_payload: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Return duplicate status and register fingerprints if unique."""
        file_hash = self.compute_sha256(image_path) if image_path else None
        if file_hash and file_hash in self._seen_file_hashes:
            return {"is_duplicate": True, "reason": "exact_image_sha256", "file_sha256": file_hash}

        text_hash = self.hash_text(text_payload) if (text_payload and len(text_payload.strip()) > 30) else None
        if text_hash and not file_hash and text_hash in self._seen_text_hashes:
            return {"is_duplicate": True, "reason": "exact_text_sha256", "text_sha256": text_hash}

        dhash_str = self.compute_dhash(image_path) if image_path else None
        if dhash_str:
            cur_h = imagehash.hex_to_hash(dhash_str)
            for existing_id, existing_h in self._seen_phashes:
                if (cur_h - existing_h) <= self.phash_hamming_threshold:
                    return {
                        "is_duplicate": True,
                        "reason": f"near_duplicate_dhash_of:{existing_id}",
                        "dhash": dhash_str,
                        "file_sha256": file_hash,
                    }
            self._seen_phashes.append((doc_id, cur_h))

        if file_hash:
            self._seen_file_hashes.add(file_hash)
        if text_hash:
            self._seen_text_hashes.add(text_hash)

        return {
            "is_duplicate": False,
            "reason": None,
            "file_sha256": file_hash,
            "dhash": dhash_str,
            "text_sha256": text_hash,
        }
