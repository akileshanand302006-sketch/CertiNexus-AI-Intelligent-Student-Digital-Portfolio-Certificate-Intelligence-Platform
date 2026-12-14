"""
CertiNexus AI — Indian ID & Document Vision Pipeline
Combines:
1. Pre-trained / fine-tuned YOLO11 & YOLOv8 models from:
   - `logasanjeev/indian-id-validator` (Id_Classifier, Aadhaar_Card, Pan_Card, Driving_License, Passport, Voter_Id)
   - `foduucom/pan-card-detection` (YOLOv8 PAN Number, Name, Father's Name, DOB detector)
2. `openbharatocr` Indian document parsers (bridged cleanly onto Python 3.14 + RapidOCR/EasyOCR
   so no `imghdr` stdlib error or missing system `tesseract.exe` occurs).
3. Crop-level upscaling + CLAHE preprocessing + RapidOCR recognition per detected YOLO box,
   preserving strict PII masking (`mask_aadhaar`, `mask_pan`).
"""

from __future__ import annotations

import logging
import os
import re
import shutil
import sys
import types
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image

from ml.extraction.schemas import mask_aadhaar, mask_pan

logger = logging.getLogger("certinexus.indian_id_vision")

# Mapping from YOLO11 Id_Classifier classes -> CertiNexus 24-class taxonomy
YOLO_ID_CLASS_TO_TAXONOMY: Dict[str, str] = {
    "aadhar_front": "aadhaar",
    "aadhar_back": "aadhaar",
    "aadhaar_front": "aadhaar",
    "aadhaar_back": "aadhaar",
    "aadhaar": "aadhaar",
    "pan_card_front": "pan",
    "pan_card": "pan",
    "pan": "pan",
    "driving_license_front": "driving_licence",
    "driving_license_back": "driving_licence",
    "driving_licence": "driving_licence",
    "voter_id": "other_administrative_document",
    "passport": "other_administrative_document",
}

# Mapping from `Pan_Card.pt` numeric IDs (logasanjeev config.json)
_PAN_YOLO11_IDX_MAP: Dict[str, str] = {
    "0": "pan number",
    "1": "name",
    "2": "father-s name",
    "3": "dob",
    "4": "pan card",
}

_OCR_READER = None


def _get_crop_ocr():
    """Lazy-cached RapidOCR / EasyOCR reader for cropped YOLO field boxes."""
    global _OCR_READER
    if _OCR_READER is not None:
        return _OCR_READER
    try:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_READER = ("rapidocr", RapidOCR())
        return _OCR_READER
    except Exception:
        pass
    try:
        import easyocr

        _OCR_READER = ("easyocr", easyocr.Reader(["en"], gpu=False, verbose=False))
        return _OCR_READER
    except Exception:
        _OCR_READER = ("none", None)
        return _OCR_READER


def ocr_image_array(img_bgr: np.ndarray) -> str:
    """Run fast OCR on a BGR numpy image (upscaled + CLAHE if small crop)."""
    if img_bgr is None or img_bgr.size == 0:
        return ""
    h, w = img_bgr.shape[:2]
    work = img_bgr
    if min(h, w) < 90:
        work = cv2.resize(work, (w * 2, h * 2), interpolation=cv2.INTER_CUBIC)
    try:
        lab = cv2.cvtColor(work, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        l = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8)).apply(l)
        work = cv2.cvtColor(cv2.merge((l, a, b)), cv2.COLOR_LAB2BGR)
    except Exception:
        pass

    backend, reader = _get_crop_ocr()
    if backend == "rapidocr" and reader is not None:
        try:
            res, _ = reader(work)
            if res:
                return " ".join(str(item[1]).strip() for item in res if len(item) >= 2 and str(item[1]).strip())
        except Exception:
            pass
    elif backend == "easyocr" and reader is not None:
        try:
            res = reader.readtext(work, detail=0)
            return " ".join(str(x).strip() for x in res if str(x).strip())
        except Exception:
            pass
    return ""


def _ensure_openbharatocr() -> Any:
    """
    Safely import `openbharatocr` on Python 3.14+ by:
    1. Providing a minimal `imghdr` shim (removed in stdlib 3.13+).
    2. Bridging `pytesseract.image_to_string` to RapidOCR/EasyOCR when system
       `tesseract` binary is unavailable.
    """
    if "imghdr" not in sys.modules:
        shim = types.ModuleType("imghdr")
        shim.what = lambda file, h=None: "jpeg"
        sys.modules["imghdr"] = shim

    import openbharatocr
    import pytesseract

    if shutil.which("tesseract") is None and not getattr(pytesseract, "_certinexus_bridged", False):
        def _bridged_image_to_string(image: Any, *args: Any, **kwargs: Any) -> str:
            if isinstance(image, str):
                arr = cv2.imread(image)
            elif isinstance(image, Image.Image):
                arr = cv2.cvtColor(np.array(image.convert("RGB")), cv2.COLOR_RGB2BGR)
            elif isinstance(image, np.ndarray):
                arr = image if image.ndim == 3 else cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
            else:
                return ""
            return ocr_image_array(arr)

        pytesseract.image_to_string = _bridged_image_to_string
        pytesseract._certinexus_bridged = True

    return openbharatocr


def _mask_sensitive_text(text: str) -> str:
    """Redact raw 12-digit Aadhaar or 10-char PAN numbers in provenance snippets."""
    t = re.sub(r"\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b", lambda m: mask_aadhaar(m.group(0)), text)
    t = re.sub(r"\b([A-Z]{5}[0-9]{4}[A-Z])\b", lambda m: mask_pan(m.group(1)), t)
    return t


class IndianIDVisionPipeline:
    """
    YOLO11/YOLOv8 visual ID classifier + field detector + OpenBharatOCR extractor.
    """

    def __init__(self, root_dir: Optional[str] = None):
        self.root_dir = root_dir or os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "..")
        )
        self.yolo_dir = os.path.join(self.root_dir, "ml", "models", "indian_id_yolo")
        self._classifier = None
        self._classifier_checked = False
        self._detectors: Dict[str, Any] = {}

    def _load_yolo_model(self, path: str) -> Any:
        if not os.path.isfile(path):
            return None
        try:
            from ultralytics import YOLO

            return YOLO(path)
        except Exception as e:
            logger.warning("Failed to load YOLO weights %s: %s", path, e)
            return None

    def _get_classifier(self) -> Any:
        if self._classifier_checked:
            return self._classifier
        self._classifier_checked = True
        tuned = os.path.join(self.yolo_dir, "id_classifier_tuned.pt")
        base = os.path.join(self.yolo_dir, "models", "Id_Classifier.pt")
        alt = os.path.join(self.yolo_dir, "id_classifier.pt")
        for cand in (tuned, base, alt):
            if os.path.isfile(cand):
                self._classifier = self._load_yolo_model(cand)
                if self._classifier is not None:
                    self._classifier_path = cand
                    break
        return self._classifier

    def _get_detectors(self, doc_type: str) -> List[Tuple[str, Any]]:
        """Return ordered list of `(detector_name, YOLO_model)` for the given document type."""
        dt = (doc_type or "").lower().strip()
        spec_map = {
            "aadhaar": [
                ("aadhaar_yolo11", os.path.join(self.yolo_dir, "models", "Aadhaar_Card.pt")),
            ],
            "pan": [
                ("pan_foduu_yolov8", os.path.join(self.yolo_dir, "best.pt")),
                ("pan_yolo11", os.path.join(self.yolo_dir, "models", "Pan_Card.pt")),
            ],
            "driving_licence": [
                ("dl_yolo11", os.path.join(self.yolo_dir, "models", "Driving_License.pt")),
            ],
            "voter_id": [
                ("voter_yolo11", os.path.join(self.yolo_dir, "models", "Voter_Id.pt")),
            ],
            "voter": [
                ("voter_yolo11", os.path.join(self.yolo_dir, "models", "Voter_Id.pt")),
            ],
            "other_administrative_document": [
                ("passport_yolo11", os.path.join(self.yolo_dir, "models", "Passport.pt")),
                ("voter_yolo11", os.path.join(self.yolo_dir, "models", "Voter_Id.pt")),
            ],
        }
        specs = spec_map.get(dt, [])
        loaded: List[Tuple[str, Any]] = []
        for name, p in specs:
            if name not in self._detectors:
                self._detectors[name] = self._load_yolo_model(p)
            if self._detectors[name] is not None:
                loaded.append((name, self._detectors[name]))
        return loaded

    def classify_image(self, image_path: str) -> Optional[Dict[str, Any]]:
        """Run YOLO11 visual ID classifier on an image path."""
        if not image_path or not os.path.isfile(image_path):
            return None
        if not image_path.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp")):
            return None
        clf = self._get_classifier()
        if clf is None:
            return None
        try:
            res_list = clf.predict(image_path, verbose=False)
            if not res_list:
                return None
            r = res_list[0]
            probs = getattr(r, "probs", None)
            if probs is None:
                return None
            top_idx = int(probs.top1)
            conf = float(probs.top1conf)
            raw_cls = str(r.names.get(top_idx, "")).lower()
            canon = YOLO_ID_CLASS_TO_TAXONOMY.get(raw_cls)
            if not canon:
                return None
            return {
                "raw_yolo_class": raw_cls,
                "predicted_class": canon,
                "confidence": round(conf, 4),
                "model_path": getattr(self, "_classifier_path", ""),
            }
        except Exception as e:
            logger.debug("YOLO ID classification skipped: %s", e)
            return None

    def extract_fields_from_image(
        self,
        image_path: str,
        doc_type: str,
        use_openbharatocr: bool = True,
    ) -> Dict[str, Any]:
        """
        Detect field bounding boxes with YOLO11/YOLOv8, crop & upscale each region,
        recognize text via RapidOCR, cross-check with OpenBharatOCR, and enforce PII masking.
        """
        out_fields: Dict[str, Any] = {}
        out_confs: Dict[str, float] = {}
        out_prov: Dict[str, str] = {}
        boxes_meta: List[Dict[str, Any]] = []

        if not image_path or not os.path.isfile(image_path):
            return {"fields": out_fields, "confidences": out_confs, "provenance": out_prov, "boxes": boxes_meta}
        if not image_path.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp")):
            return {"fields": out_fields, "confidences": out_confs, "provenance": out_prov, "boxes": boxes_meta}

        img_bgr = cv2.imread(image_path)
        if img_bgr is None:
            return {"fields": out_fields, "confidences": out_confs, "provenance": out_prov, "boxes": boxes_meta}
        ih, iw = img_bgr.shape[:2]

        detectors = self._get_detectors(doc_type)
        for det_name, model in detectors:
            try:
                preds = model.predict(image_path, conf=0.22, verbose=False)
                if not preds:
                    continue
                pred = preds[0]
                if pred.boxes is None:
                    continue
                for box in pred.boxes:
                    cls_id = int(box.cls[0])
                    cls_name = str(pred.names.get(cls_id, cls_id)).lower().strip()
                    if det_name == "pan_yolo11":
                        cls_name = _PAN_YOLO11_IDX_MAP.get(cls_name, cls_name)
                    score = float(box.conf[0])
                    x0, y0, x1, y1 = [float(v) for v in box.xyxy[0].tolist()]
                    pad_x = max(4.0, (x1 - x0) * 0.06)
                    pad_y = max(3.0, (y1 - y0) * 0.08)
                    cx0 = max(0, int(x0 - pad_x))
                    cy0 = max(0, int(y0 - pad_y))
                    cx1 = min(iw, int(x1 + pad_x))
                    cy1 = min(ih, int(y1 + pad_y))
                    if cx1 <= cx0 or cy1 <= cy0:
                        continue

                    crop = img_bgr[cy0:cy1, cx0:cx1]
                    crop_txt = ocr_image_array(crop).strip()
                    if not crop_txt:
                        continue

                    boxes_meta.append({
                        "detector": det_name,
                        "label": cls_name,
                        "det_conf": round(score, 4),
                        "norm_bbox": [round(cx0 / iw, 4), round(cy0 / ih, 4), round(cx1 / iw, 4), round(cy1 / ih, 4)],
                        "ocr_text": _mask_sensitive_text(crop_txt),
                    })
                    self._map_crop_to_field(
                        cls_name=cls_name,
                        crop_txt=crop_txt,
                        score=score,
                        out_fields=out_fields,
                        out_confs=out_confs,
                        out_prov=out_prov,
                    )
            except Exception as e:
                logger.debug("Detector %s failed on %s: %s", det_name, image_path, e)

        if use_openbharatocr:
            self._merge_openbharatocr(image_path, doc_type, out_fields, out_confs, out_prov)

        return {
            "fields": out_fields,
            "confidences": out_confs,
            "provenance": out_prov,
            "boxes": boxes_meta,
        }

    def _map_crop_to_field(
        self,
        cls_name: str,
        crop_txt: str,
        score: float,
        out_fields: Dict[str, Any],
        out_confs: Dict[str, float],
        out_prov: Dict[str, str],
    ) -> None:
        c = cls_name.lower()
        conf = round(min(0.96, 0.72 + score * 0.24), 4)

        if "aadhaar_number" in c or c == "aadhaar":
            digits = re.sub(r"\D", "", crop_txt)
            m = re.search(r"\d{12}", digits)
            if m and not out_fields.get("aadhaar_number"):
                masked = mask_aadhaar(m.group(0))
                out_fields["aadhaar_number"] = masked
                out_confs["aadhaar_number"] = conf
                out_prov["aadhaar_number"] = f"YOLO-crop: {masked}"

        elif "pan number" in c or c == "pan":
            m = re.search(r"\b([A-Z]{5}[0-9]{4}[A-Z])\b", crop_txt.upper().replace(" ", ""))
            if m and not out_fields.get("pan_number"):
                masked = mask_pan(m.group(1))
                out_fields["pan_number"] = masked
                out_confs["pan_number"] = conf
                out_prov["pan_number"] = f"YOLO-crop: {masked}"

        elif "dl_no" in c:
            cand = re.sub(r"[^A-Z0-9]", "", crop_txt.upper())
            if len(cand) >= 10 and not out_fields.get("dl_number"):
                out_fields["dl_number"] = f"{cand[:4]}****{cand[-4:]}"
                out_confs["dl_number"] = conf
                out_prov["dl_number"] = "YOLO-crop (masked)"

        elif "voter_id" in c or c == "idcard":
            m = re.search(r"\b([A-Z]{3}[0-9]{7})\b", crop_txt.upper().replace(" ", ""))
            if m and not out_fields.get("epic_number"):
                out_fields["epic_number"] = f"{m.group(1)[:3]}****{m.group(1)[-3:]}"
                out_confs["epic_number"] = conf
                out_prov["epic_number"] = "YOLO-crop (masked)"

        elif "dob" in c:
            m = re.search(r"\b([0-3]?\d[/-][0-1]?\d[/-](?:19\d\d|20\d\d))\b", crop_txt)
            if not m:
                m = re.search(r"\b((?:19|20)\d{2})\b", crop_txt)
            if m and not out_fields.get("dob"):
                out_fields["dob"] = m.group(1)
                out_confs["dob"] = conf
                out_prov["dob"] = f"YOLO-crop: {m.group(1)}"

        elif "gender" in c:
            tl = crop_txt.lower()
            if "female" in tl or "fem" in tl or "महिला" in tl or "பெண்" in tl:
                val = "Female"
            elif "male" in tl or "mal" in tl or "पुरुष" in tl or "ஆண்" in tl:
                val = "Male"
            else:
                val = None
            if val and not out_fields.get("gender"):
                out_fields["gender"] = val
                out_confs["gender"] = conf

        elif "father" in c or "relation" in c:
            cleaned = re.sub(r"(?i)\b(?:father'?s?\s*name|s/o|d/o|w/o|c/o|name)\b[:\s-]*", "", crop_txt)
            cleaned = re.sub(r"[^A-Za-z.\s]", " ", cleaned).strip()
            cleaned = re.sub(r"\s+", " ", cleaned)
            if len(cleaned) >= 3 and not out_fields.get("guardian_name"):
                out_fields["guardian_name"] = cleaned.title()
                out_confs["guardian_name"] = conf
                out_prov["guardian_name"] = f"YOLO-crop: {cleaned.title()}"

        elif "name" in c and "father" not in c:
            cleaned = re.sub(r"(?i)\b(?:name|cardholder|income\s*tax|government|india)\b[:\s-]*", "", crop_txt)
            cleaned = re.sub(r"[^A-Za-z.\s]", " ", cleaned).strip()
            cleaned = re.sub(r"\s+", " ", cleaned)
            if 3 <= len(cleaned) <= 50 and len(cleaned.split()) <= 5 and not out_fields.get("recipient_name"):
                out_fields["recipient_name"] = cleaned.title()
                out_confs["recipient_name"] = conf
                out_prov["recipient_name"] = f"YOLO-crop: {cleaned.title()}"

        elif "address" in c or c == "add":
            cleaned = re.sub(r"(?i)^address\s*[:\s-]*", "", crop_txt).strip()
            if len(cleaned) >= 8 and not out_fields.get("address"):
                out_fields["address"] = cleaned
                out_confs["address"] = conf

        elif "blood" in c:
            m = re.search(r"\b(A|B|AB|O)[+-]\b", crop_txt.upper())
            if m and not out_fields.get("blood_group"):
                out_fields["blood_group"] = m.group(0)
                out_confs["blood_group"] = conf

    def _merge_openbharatocr(
        self,
        image_path: str,
        doc_type: str,
        out_fields: Dict[str, Any],
        out_confs: Dict[str, float],
        out_prov: Dict[str, str],
    ) -> None:
        try:
            ob = _ensure_openbharatocr()
        except Exception as e:
            logger.debug("openbharatocr unavailable: %s", e)
            return

        dt = (doc_type or "").lower().strip()
        try:
            res: Dict[str, Any] = {}
            if dt == "pan":
                res = ob.pan(image_path) or {}
                if res.get("PAN Number") and not out_fields.get("pan_number"):
                    m = re.search(r"[A-Z]{5}[0-9]{4}[A-Z]", str(res["PAN Number"]).upper())
                    if m:
                        out_fields["pan_number"] = mask_pan(m.group(0))
                        out_confs["pan_number"] = 0.90
                        out_prov["pan_number"] = "openbharatocr"
                if res.get("Father's Name") and not out_fields.get("guardian_name"):
                    fn = str(res["Father's Name"]).strip().title()
                    if len(fn) >= 3:
                        out_fields["guardian_name"] = fn
                        out_confs["guardian_name"] = 0.80
                if res.get("Full Name") and not out_fields.get("recipient_name"):
                    nm = str(res["Full Name"]).strip().title()
                    if len(nm) >= 3:
                        out_fields["recipient_name"] = nm
                        out_confs["recipient_name"] = 0.82
                if res.get("Date of Birth") and not out_fields.get("dob"):
                    out_fields["dob"] = str(res["Date of Birth"]).strip()
                    out_confs["dob"] = 0.84

            elif dt == "aadhaar":
                res = ob.front_aadhaar(image_path) or {}
                if res.get("Aadhaar Number") and not out_fields.get("aadhaar_number"):
                    digits = re.sub(r"\D", "", str(res["Aadhaar Number"]))
                    if len(digits) == 12:
                        out_fields["aadhaar_number"] = mask_aadhaar(digits)
                        out_confs["aadhaar_number"] = 0.90
                        out_prov["aadhaar_number"] = "openbharatocr"
                if res.get("Full Name") and not out_fields.get("recipient_name"):
                    nm = str(res["Full Name"]).strip().title()
                    if 3 <= len(nm) <= 50:
                        out_fields["recipient_name"] = nm
                        out_confs["recipient_name"] = 0.80
                if res.get("Date of Birth") and not out_fields.get("dob"):
                    out_fields["dob"] = str(res["Date of Birth"]).strip()
                    out_confs["dob"] = 0.84
                if res.get("Gender") and not out_fields.get("gender"):
                    g = str(res["Gender"]).strip().title()
                    if g in ("Male", "Female", "Transgender"):
                        out_fields["gender"] = g
                        out_confs["gender"] = 0.85

            elif dt == "driving_licence":
                res = ob.driving_licence(image_path) or {}
                if res.get("Driving Licence Number") and not out_fields.get("dl_number"):
                    dl = re.sub(r"\s+", "", str(res["Driving Licence Number"]).upper())
                    if len(dl) >= 8:
                        out_fields["dl_number"] = f"{dl[:4]}****{dl[-4:]}"
                        out_confs["dl_number"] = 0.88
                        out_prov["dl_number"] = "openbharatocr"
                if res.get("Name") and not out_fields.get("recipient_name"):
                    out_fields["recipient_name"] = str(res["Name"]).strip().title()
                    out_confs["recipient_name"] = 0.80

            elif dt in ("voter_id", "voter"):
                res = ob.voter_id_front(image_path) or {}
                if res.get("Voter ID") and not out_fields.get("epic_number"):
                    vid = str(res["Voter ID"]).strip().upper()
                    out_fields["epic_number"] = f"{vid[:3]}****{vid[-3:]}" if len(vid) >= 6 else vid
                    out_confs["epic_number"] = 0.86

            elif dt in ("vehicle_rc", "vehicle_registration_certificate"):
                res = ob.vehicle_registration(image_path) or {}
                if res.get("Registration Number") and not out_fields.get("registration_number"):
                    out_fields["registration_number"] = str(res["Registration Number"]).strip().upper()
                    out_confs["registration_number"] = 0.86
        except Exception as e:
            logger.debug("openbharatocr %s fallback skipped: %s", dt, e)


_GLOBAL_ID_VISION: Optional[IndianIDVisionPipeline] = None


def get_indian_id_vision_pipeline() -> IndianIDVisionPipeline:
    global _GLOBAL_ID_VISION
    if _GLOBAL_ID_VISION is None:
        _GLOBAL_ID_VISION = IndianIDVisionPipeline()
    return _GLOBAL_ID_VISION
