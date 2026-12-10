"""
CertiNexus AI — Dataset Integrity & Annotation Verification Engine
Validates image readability, SHA-256 checksums, normalized bounding boxes, and canonical schemas.
"""

from __future__ import annotations

import hashlib
import os
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image


class IntegrityChecker:
    """Validates downloaded files, images, bounding boxes, and annotations."""

    @staticmethod
    def sha256_file(path: str, chunk_size: int = 1024 * 1024) -> Optional[str]:
        if not os.path.isfile(path):
            return None
        h = hashlib.sha256()
        with open(path, "rb") as f:
            while True:
                chunk = f.read(chunk_size)
                if not chunk:
                    break
                h.update(chunk)
        return h.hexdigest()

    @staticmethod
    def verify_image(path: str) -> Tuple[bool, Optional[Tuple[int, int]], Optional[str]]:
        if not path or not os.path.isfile(path):
            return False, None, "file_missing"
        try:
            with Image.open(path) as img:
                img.verify()
            with Image.open(path) as img2:
                img2.load()
                w, h = img2.size
            if w <= 0 or h <= 0:
                return False, (w, h), "zero_dimensions"
            return True, (w, h), None
        except Exception as e:
            return False, None, f"corrupt_image:{e}"

    @staticmethod
    def validate_bbox(bbox: List[Any], normalized: bool = True) -> Tuple[bool, Optional[str]]:
        if not isinstance(bbox, (list, tuple)) or len(bbox) != 4:
            return False, "bbox_not_4_tuple"
        try:
            x0, y0, x1, y1 = [float(v) for v in bbox]
        except (TypeError, ValueError):
            return False, "bbox_non_numeric"
        if x1 < x0 or y1 < y0:
            return False, "bbox_inverted"
        if normalized and (x0 < -0.05 or y0 < -0.05 or x1 > 1.05 or y1 > 1.05):
            return False, "bbox_out_of_normalized_range"
        return True, None

    @classmethod
    def validate_canonical_sample(
        cls,
        sample: Dict[str, Any],
        dataset_root: str = "",
        check_image_file: bool = True,
    ) -> Dict[str, Any]:
        errors: List[str] = []
        warnings: List[str] = []

        for req in ("document_id", "source_dataset", "split", "document_type"):
            if not sample.get(req):
                errors.append(f"missing_{req}")

        img_rel = sample.get("image_path")
        if img_rel and check_image_file:
            full_img = img_rel if os.path.isabs(img_rel) else os.path.join(dataset_root, img_rel)
            ok, dims, err = cls.verify_image(full_img)
            if not ok:
                errors.append(err or "invalid_image")
            elif dims and (dims[0] < 32 or dims[1] < 32):
                warnings.append(f"tiny_image:{dims[0]}x{dims[1]}")

        bboxes = sample.get("bounding_boxes") or []
        bad_boxes = 0
        for b in bboxes[:200]:
            coords = b.get("norm_bbox") if isinstance(b, dict) else b
            norm_flag = isinstance(b, dict) and "norm_bbox" in b
            ok_b, _ = cls.validate_bbox(coords, normalized=norm_flag) if coords is not None else (True, None)
            if not ok_b:
                bad_boxes += 1
        if bad_boxes:
            warnings.append(f"invalid_bboxes:{bad_boxes}")

        if not sample.get("ground_truth") and not sample.get("entities") and not sample.get("layout_blocks") and not sample.get("table_structure"):
            warnings.append("empty_supervision_payload")

        return {
            "valid": len(errors) == 0,
            "errors": errors,
            "warnings": warnings,
        }
