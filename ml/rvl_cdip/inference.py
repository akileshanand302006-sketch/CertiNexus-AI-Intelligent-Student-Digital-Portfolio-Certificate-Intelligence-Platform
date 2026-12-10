"""
CertiNexus AI — RVL-CDIP Production Visual Classifier Service
Loads the promoted PyTorch checkpoint cleanly with top-k predictions, confidence
uncertainty checking, rollback path support, and PDF page rendering fallback.
"""

from __future__ import annotations

import io
import os
import threading
import time
from typing import Any, Dict, List, Optional

import fitz
import torch
from PIL import Image, ImageOps

from ml.datasets.manager.manifest import load_json_safe
from ml.rvl_cdip.preprocessing import build_transforms
from ml.rvl_cdip.trainer import build_rvl_model


class RVLCDIPVisualClassifier:
    """Thread-safe inference wrapper for promoted 16-class RVL-CDIP vision classifier."""

    def __init__(
        self,
        root_dir: Optional[str] = None,
        uncertainty_conf_threshold: float = 0.55,
        uncertainty_margin_threshold: float = 0.12,
    ):
        self.root_dir = root_dir or os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "..")
        )
        self.uncertainty_conf_threshold = uncertainty_conf_threshold
        self.uncertainty_margin_threshold = uncertainty_margin_threshold
        self._lock = threading.Lock()
        self._loaded = False
        self._model = None
        self._transform = None
        self._class_names: List[str] = []
        self._model_version = "unloaded"
        self._architecture = "unknown"
        self._device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    def is_available(self) -> bool:
        prod_ckpt = os.path.join(self.root_dir, "ml", "models", "rvl_cdip", "production", "best_model.pt")
        return os.path.isfile(prod_ckpt)

    def _ensure_loaded(self) -> bool:
        if self._loaded and self._model is not None:
            return True
        with self._lock:
            if self._loaded and self._model is not None:
                return True
            prod_dir = os.path.join(self.root_dir, "ml", "models", "rvl_cdip", "production")
            ckpt_path = os.path.join(prod_dir, "best_model.pt")
            if not os.path.isfile(ckpt_path):
                return False
            ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
            meta = load_json_safe(os.path.join(prod_dir, "production_meta.json"), {})
            arch = ckpt["architecture"]
            num_classes = int(ckpt["num_classes"])
            self._class_names = list(ckpt["class_names"])
            image_size = int(ckpt.get("image_size", 224))
            model, _, _ = build_rvl_model(arch, num_classes=num_classes, pretrained=False)
            model.load_state_dict(ckpt["model_state_dict"])
            model.to(self._device)
            model.eval()
            self._model = model
            self._transform = build_transforms(image_size=image_size, is_train=False)
            self._model_version = meta.get("model_version") or ckpt.get("experiment_id", "rvl-cdip-v1")
            self._architecture = arch
            self._loaded = True
            return True

    def _open_as_pil(self, file_path: Optional[str] = None, raw_bytes: Optional[bytes] = None) -> Image.Image:
        if raw_bytes is not None:
            if raw_bytes.startswith(b"%PDF"):
                doc = fitz.open(stream=raw_bytes, filetype="pdf")
                try:
                    pix = doc[0].get_pixmap(dpi=150)
                    return Image.frombytes("RGB" if pix.n == 3 else "RGBA", [pix.width, pix.height], pix.samples).convert("RGB")
                finally:
                    doc.close()
            with Image.open(io.BytesIO(raw_bytes)) as im:
                return ImageOps.exif_transpose(im).convert("RGB")

        if not file_path or not os.path.isfile(file_path):
            raise FileNotFoundError(f"Document image not found: {file_path}")
        if file_path.lower().endswith(".pdf"):
            doc = fitz.open(file_path)
            try:
                pix = doc[0].get_pixmap(dpi=150)
                return Image.frombytes("RGB" if pix.n == 3 else "RGBA", [pix.width, pix.height], pix.samples).convert("RGB")
            finally:
                doc.close()
        with Image.open(file_path) as im:
            im.load()
            return ImageOps.exif_transpose(im).convert("RGB")

    def predict(
        self,
        file_path: Optional[str] = None,
        raw_bytes: Optional[bytes] = None,
        top_k: int = 3,
    ) -> Dict[str, Any]:
        """Classify a document image or PDF page 1 cleanly."""
        if not self._ensure_loaded():
            raise RuntimeError("No promoted RVL-CDIP production model checkpoint found.")

        t0 = time.time()
        pil_img = self._open_as_pil(file_path=file_path, raw_bytes=raw_bytes)
        tensor = self._transform(pil_img).unsqueeze(0).to(self._device)

        with torch.no_grad():
            logits = self._model(tensor)
            probs = torch.softmax(logits, dim=1).squeeze(0).cpu().tolist()

        ranked = sorted(
            [(self._class_names[i], round(float(p), 4)) for i, p in enumerate(probs)],
            key=lambda x: x[1],
            reverse=True,
        )
        top_k_list = [{"class": c, "confidence": p} for c, p in ranked[: max(1, top_k)]]
        best_class, best_conf = ranked[0]
        second_conf = ranked[1][1] if len(ranked) > 1 else 0.0
        margin = round(best_conf - second_conf, 4)

        uncertain = (best_conf < self.uncertainty_conf_threshold) or (margin < self.uncertainty_margin_threshold)
        review_reason = None
        if best_conf < self.uncertainty_conf_threshold:
            review_reason = f"Low confidence ({best_conf:.2f} < {self.uncertainty_conf_threshold:.2f})"
        elif margin < self.uncertainty_margin_threshold:
            review_reason = f"Close top-2 predictions ({best_class}={best_conf:.2f} vs {ranked[1][0]}={second_conf:.2f})"

        return {
            "predicted_class": best_class,
            "confidence": best_conf,
            "top_predictions": top_k_list,
            "uncertain": uncertain,
            "review_reason": review_reason,
            "confidence_margin": margin,
            "model_version": self._model_version,
            "architecture": self._architecture,
            "inference_ms": round((time.time() - t0) * 1000.0, 2),
        }
