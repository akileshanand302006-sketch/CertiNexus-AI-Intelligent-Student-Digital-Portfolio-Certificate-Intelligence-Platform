"""
CertiNexus AI — CPU Image Preprocessing & Storage-Efficient Resizing
Resizes oversized document scans while preserving legibility and aspect ratio
for 6 GB VRAM (RTX 3050) / CPU training budgets.
"""

from __future__ import annotations

import os
from typing import Any, Dict, Tuple

from PIL import Image

from ml.ocr.preprocessing import ImagePreprocessor


def preprocess_and_resize_for_training(
    image_path: str,
    max_long_edge: int = 1400,
) -> Tuple[bool, Dict[str, Any]]:
    """
    Validate readability and record dimension metadata; optionally downscale in-place
    only when oversized (> max_long_edge) to save disk & VRAM without duplicating files.
    """
    if not image_path or not os.path.isfile(image_path):
        return False, {"error": "file_missing"}
    try:
        with Image.open(image_path) as img:
            w, h = img.size
            meta: Dict[str, Any] = {"orig_width": w, "orig_height": h, "resized": False}
            if max(w, h) > max_long_edge:
                scale = max_long_edge / float(max(w, h))
                nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
                resized = img.convert("RGB").resize((nw, nh), Image.Resampling.LANCZOS)
                resized.save(image_path, format="PNG", optimize=True)
                meta.update({"new_width": nw, "new_height": nh, "scale_factor": round(scale, 4), "resized": True})
        return True, meta
    except Exception as e:
        return False, {"error": str(e)}


def enhance_scan_array(img_bgr):
    """Apply non-destructive deskew + contrast normalization from ml.ocr.preprocessing."""
    return ImagePreprocessor.preprocess_for_ocr(img_bgr)
