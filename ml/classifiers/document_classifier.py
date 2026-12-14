"""
CertiNexus AI — Layout-Aware 24-Category Document Classifier & Multi-Page Aggregator

Supports:
1. 2D Layout + Text Feature Classifier (TF-IDF word/char + spatial block/table/quadrant features)
2. LayoutLMv3 (`microsoft/layoutlmv3-base`) multimodal document transformer adapter
3. Multi-page aggregation & mixed/unrelated page detection
4. Abstention to `unknown` when evidence is insufficient
5. Classifier versioning and prediction metadata provenance
"""

from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np

from ml.extraction.taxonomy import DOCUMENT_CATEGORIES_24, IndianDocumentTaxonomy

logger = logging.getLogger("certinexus.document_classifier")

CLASSIFIER_VERSION = "CertiNexus-DocClassifier-v2.0"


@dataclass
class PageClassification:
    page_number: int
    predicted_class: str
    confidence: float
    top_candidates: List[Dict[str, Any]] = field(default_factory=list)
    evidence_signals: List[str] = field(default_factory=list)
    layout_summary: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "page_number": self.page_number,
            "predicted_class": self.predicted_class,
            "confidence": round(float(self.confidence), 4),
            "top_candidates": self.top_candidates,
            "evidence_signals": self.evidence_signals,
            "layout_summary": self.layout_summary,
        }


@dataclass
class DocumentClassificationResult:
    predicted_class: str
    display_label: str
    schema_family: str
    confidence: float
    requires_review: bool
    is_mixed_document: bool
    mixed_page_alerts: List[str]
    page_predictions: List[PageClassification]
    classifier_version: str
    model_backend: str
    prediction_metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "predicted_class": self.predicted_class,
            "display_label": self.display_label,
            "schema_family": self.schema_family,
            "confidence": round(float(self.confidence), 4),
            "requires_review": self.requires_review,
            "is_mixed_document": self.is_mixed_document,
            "mixed_page_alerts": self.mixed_page_alerts,
            "page_predictions": [p.to_dict() for p in self.page_predictions],
            "classifier_version": self.classifier_version,
            "model_backend": self.model_backend,
            "prediction_metadata": self.prediction_metadata,
        }


class LayoutFeatureExtractor:
    """Extracts 2D spatial & structural features from a PageLayout or block list."""

    FEATURE_NAMES = [
        "num_blocks",
        "num_tables",
        "table_row_total",
        "kv_ratio",
        "list_ratio",
        "header_ratio",
        "footer_ratio",
        "top_left_density",
        "top_right_density",
        "bottom_left_density",
        "bottom_right_density",
        "avg_width_norm",
        "has_qr",
        "aspect_ratio",
        "digit_ratio",
        "upper_ratio",
        "line_count",
        "two_column_flag",
    ]

    @classmethod
    def extract(cls, page_dict_or_obj: Any, text: str = "") -> np.ndarray:
        blocks = []
        tables = []
        qr_codes = []
        width, height = 600.0, 800.0

        if page_dict_or_obj is not None:
            if isinstance(page_dict_or_obj, dict):
                blocks = page_dict_or_obj.get("blocks", [])
                tables = page_dict_or_obj.get("tables", [])
                qr_codes = page_dict_or_obj.get("qr_codes", [])
                width = float(page_dict_or_obj.get("width", 600.0) or 600.0)
                height = float(page_dict_or_obj.get("height", 800.0) or 800.0)
                if not text:
                    text = page_dict_or_obj.get("reading_order_text", "") or page_dict_or_obj.get("raw_text", "")
            else:
                blocks = getattr(page_dict_or_obj, "blocks", []) or []
                tables = getattr(page_dict_or_obj, "tables", []) or []
                qr_codes = getattr(page_dict_or_obj, "qr_codes", []) or []
                width = float(getattr(page_dict_or_obj, "width", 600.0) or 600.0)
                height = float(getattr(page_dict_or_obj, "height", 800.0) or 800.0)
                if not text:
                    text = getattr(page_dict_or_obj, "reading_order_text", "") or getattr(page_dict_or_obj, "raw_text", "")

        n_blocks = max(len(blocks), 1)
        kv_cnt = 0
        list_cnt = 0
        hdr_cnt = 0
        ftr_cnt = 0
        q_tl = q_tr = q_bl = q_br = 0
        widths = []
        left_half = 0
        right_half = 0

        for b in blocks:
            btype = b.get("block_type", "paragraph") if isinstance(b, dict) else getattr(b, "block_type", "paragraph")
            nb = b.get("norm_bbox", [0, 0, 1, 1]) if isinstance(b, dict) else getattr(b, "norm_bbox", [0, 0, 1, 1])
            if btype == "key_value":
                kv_cnt += 1
            elif btype == "list":
                list_cnt += 1
            elif btype == "header":
                hdr_cnt += 1
            elif btype == "footer":
                ftr_cnt += 1

            cx = (nb[0] + nb[2]) / 2.0
            cy = (nb[1] + nb[3]) / 2.0
            bw = max(0.0, nb[2] - nb[0])
            widths.append(bw)
            if cx < 0.5 and cy < 0.5:
                q_tl += 1
            elif cx >= 0.5 and cy < 0.5:
                q_tr += 1
            elif cx < 0.5 and cy >= 0.5:
                q_bl += 1
            else:
                q_br += 1

            if bw < 0.48:
                if cx < 0.48:
                    left_half += 1
                elif cx > 0.52:
                    right_half += 1

        table_rows = 0
        for t in tables:
            table_rows += t.get("num_rows", 0) if isinstance(t, dict) else getattr(t, "num_rows", 0)

        t_len = max(len(text), 1)
        digit_ratio = sum(1 for c in text if c.isdigit()) / t_len
        upper_ratio = sum(1 for c in text if c.isupper()) / t_len
        line_count = len([l for l in text.splitlines() if l.strip()])
        two_col = 1.0 if (left_half >= 4 and right_half >= 4) else 0.0

        return np.array([
            float(len(blocks)),
            float(len(tables)),
            float(table_rows),
            kv_cnt / n_blocks,
            list_cnt / n_blocks,
            hdr_cnt / n_blocks,
            ftr_cnt / n_blocks,
            q_tl / n_blocks,
            q_tr / n_blocks,
            q_bl / n_blocks,
            q_br / n_blocks,
            float(np.mean(widths)) if widths else 0.5,
            1.0 if qr_codes else 0.0,
            width / max(height, 1.0),
            digit_ratio,
            upper_ratio,
            float(line_count),
            two_col,
        ], dtype=np.float32)


# =============================================================================
# LayoutLMv3 Multimodal Classifier Adapter
# =============================================================================

class LayoutLMv3DocumentClassifier:
    """
    LayoutLMv3 (`microsoft/layoutlmv3-base`) sequence classifier using
    page image + OCR words + 2D bounding boxes normalized to [0, 1000].
    """

    DEFAULT_MODEL_NAME = "microsoft/layoutlmv3-base"

    def __init__(self, model_dir_or_name: Optional[str] = None, device: str = "cpu"):
        self.model_dir_or_name = model_dir_or_name or self.DEFAULT_MODEL_NAME
        self.device = device
        self.processor = None
        self.model = None
        self.id2label: Dict[int, str] = {}
        self.is_loaded = False

    def load(self, local_only: bool = True) -> bool:
        try:
            from transformers import LayoutLMv3ForSequenceClassification, LayoutLMv3Processor
            self.processor = LayoutLMv3Processor.from_pretrained(
                self.model_dir_or_name,
                apply_ocr=False,
                local_files_only=local_only,
            )
            self.model = LayoutLMv3ForSequenceClassification.from_pretrained(
                self.model_dir_or_name,
                local_files_only=local_only,
            )
            self.model.to(self.device)
            self.model.eval()
            self.id2label = {int(k): str(v) for k, v in self.model.config.id2label.items()}
            self.is_loaded = True
            return True
        except Exception as e:
            logger.info("LayoutLMv3 checkpoint not loaded (%s): %s", self.model_dir_or_name, e)
            self.is_loaded = False
            return False

    @staticmethod
    def _to_1000_boxes(norm_boxes: List[List[float]]) -> List[List[int]]:
        out: List[List[int]] = []
        for b in norm_boxes:
            x0 = max(0, min(1000, int(round(b[0] * 1000))))
            y0 = max(0, min(1000, int(round(b[1] * 1000))))
            x1 = max(x0, min(1000, int(round(b[2] * 1000))))
            y1 = max(y0, min(1000, int(round(b[3] * 1000))))
            out.append([x0, y0, x1, y1])
        return out

    def predict_page(
        self,
        pil_image: Any,
        words: List[str],
        norm_boxes: List[List[float]],
    ) -> Optional[Dict[str, Any]]:
        if not self.is_loaded:
            return None
        if not words:
            return None

        import torch
        boxes_1000 = self._to_1000_boxes(norm_boxes)
        encoding = self.processor(
            pil_image,
            words[:512],
            boxes=boxes_1000[:512],
            truncation=True,
            max_length=512,
            padding="max_length",
            return_tensors="pt",
        )
        encoding = {k: v.to(self.device) for k, v in encoding.items()}
        with torch.no_grad():
            outputs = self.model(**encoding)
            probs = torch.softmax(outputs.logits, dim=-1).cpu().numpy()[0]

        best_idx = int(np.argmax(probs))
        sorted_idx = np.argsort(probs)[::-1][:5]
        return {
            "predicted_class": self.id2label.get(best_idx, "unknown"),
            "confidence": float(probs[best_idx]),
            "top_candidates": [
                {"category": self.id2label.get(int(i), str(i)), "probability": round(float(probs[i]), 4)}
                for i in sorted_idx
            ],
        }


# =============================================================================
# Trainable Layout + Text 24-Category Classifier
# =============================================================================

class LayoutTextDocumentClassifier:
    """
    Calibrated multi-class classifier combining TF-IDF (word + char_wb) with
    2D layout/structural features across the 24 document categories.
    """

    def __init__(self, model_path: Optional[str] = None):
        self.model_path = model_path
        self.vectorizer = None
        self.scaler = None
        self.classifier = None
        self.classes_: List[str] = []
        self.metadata: Dict[str, Any] = {}
        self.is_loaded = False

    def load(self) -> bool:
        if not self.model_path or not os.path.exists(self.model_path):
            return False
        try:
            bundle = joblib.load(self.model_path)
            self.vectorizer = bundle["vectorizer"]
            self.scaler = bundle["scaler"]
            self.classifier = bundle["classifier"]
            self.classes_ = list(bundle["classes"])
            self.metadata = bundle.get("metadata", {})
            self.is_loaded = True
            return True
        except Exception as e:
            logger.warning("Failed to load LayoutTextDocumentClassifier from %s: %s", self.model_path, e)
            return False

    def predict_proba(self, text: str, layout_vec: np.ndarray) -> Dict[str, float]:
        if not self.is_loaded:
            raise RuntimeError("LayoutTextDocumentClassifier not loaded")
        from scipy.sparse import hstack, csr_matrix

        x_text = self.vectorizer.transform([text or ""])
        x_lay = self.scaler.transform(layout_vec.reshape(1, -1))
        x_comb = hstack([x_text, csr_matrix(x_lay)])
        probs = self.classifier.predict_proba(x_comb)[0]
        return {cls: float(p) for cls, p in zip(self.classes_, probs)}


# =============================================================================
# Unified Multi-Page 24-Class Document Classifier
# =============================================================================

class MultiPageDocumentClassifier:
    """
    Classifies single or multi-page documents into the 24 supported categories,
    integrating layout features, structural heuristics, optional trained ML model,
    and optional LayoutLMv3 checkpoint.
    """

    CATEGORY_PATTERNS: Dict[str, List[Tuple[str, float]]] = {
        "aadhaar": [
            (r"\b(?:aadhaar|uidai|unique\s*identification\s*authority\s*of\s*india)\b", 4.0),
            (r"\b(?:mera\s*aadhaar|aam\s*aadmi\s*ka\s*adhikar|भारत\s*सरकार|आधार)\b", 3.5),
            (r"\b\d{4}\s\d{4}\s\d{4}\b", 3.5),
            (r"\b(?:vid\s*[:\s]?\s*\d{4}\s\d{4}\s\d{4}\s\d{4}|help@uidai\.gov\.in)\b", 3.0),
        ],
        "pan": [
            (r"\b(?:income\s*tax\s*department|permanent\s*account\s*number|आयकर\s*विभाग)\b", 4.5),
            (r"\b[A-Z]{5}[0-9]{4}[A-Z]\b", 4.5),
            (r"\b(?:govt\.?\s*of\s*india)\b", 1.5),
        ],
        "driving_licence": [
            (r"\b(?:driving\s*licen[cs]e|driver['’]?s\s*licen[cs]e|motor\s*vehicles\s*department)\b", 4.5),
            (r"\b(?:transport\s*department|licensing\s*authority|form\s*7|mcwg|lmv|mcwog)\b", 3.0),
            (r"\b[A-Z]{2}[- ]?\d{2}[- ]?(?:19|20)\d{2}\s?\d{7}\b", 4.0),
        ],
        "vehicle_registration_certificate": [
            (r"\b(?:certificate\s*of\s*registration|registration\s*certificate|form\s*23)\b", 4.0),
            (r"\b(?:chassis\s*no|engine\s*no|maker['’]?s\s*name|cubic\s*capacity|laden\s*weight)\b", 3.5),
        ],
        "property_patta_document": [
            (r"\b(?:patta|chitta|land\s*records|patta\s*pass\s*book|khatauni|pattadar)\b", 4.5),
            (r"\b(?:survey\s*number|survey\s*no|subdivision|revenue\s*department|பட்டா|खतौनी)\b", 3.0),
        ],
        "income_certificate": [
            (r"\b(?:income\s*certificate|annual\s*family\s*income|annual\s*income)\b", 5.0),
            (r"\b(?:tahsildar|revenue\s*inspector|taluk\s*office)\b", 2.0),
        ],
        "bank_passbook_document": [
            (r"\b(?:passbook|pass\s*book|bank\s*statement|statement\s*of\s*account)\b", 4.5),
            (r"\b(?:ifsc\s*code|cif\s*no|savings\s*bank|ledger\s*balance|a/c\s*no)\b", 3.5),
        ],
        "other_administrative_document": [
            (r"\b(?:election\s*commission\s*of\s*india|elector\s*photo\s*identity\s*card|epic\s*no|voter\s*id)\b", 4.5),
            (r"\b[A-Z]{3}[0-9]{7}\b", 4.0),
            (r"\b(?:residence\s*certificate|domicile\s*certificate|nativity\s*certificate|bonafide\s*certificate)\b", 4.0),
        ],
        "academic_marksheet": [
            (r"\b(?:statement\s*of\s*marks|marksheet|mark\s*sheet|grade\s*sheet|grade\s*card|marks\s*statement)\b", 4.5),
            (r"\b(?:sslc|secondary\s*school\s*leaving|hsc|higher\s*secondary|matriculation|board\s*of\s*secondary\s*education|cbse|icse)\b", 4.5),
            (r"\b(?:controller\s*of\s*examinations|internal\s*marks|external\s*marks|maximum\s*marks|credits\s*earned|marks\s*obtained|grand\s*total)\b", 3.0),
            (r"\b(?:sgpa|cgpa|subject\s*code|course\s*code|register\s*no|roll\s*no|theory|practical)\b", 2.5),
        ],
        "semester_result": [
            (r"\b(?:semester\s*result|provisional\s*result|end\s*semester\s*examination|semester\s*grade)\b", 4.5),
            (r"\b(?:arrear|reappearance|sgpa|pass|fail)\b", 2.0),
        ],
        "transcript": [
            (r"\b(?:academic\s*transcript|official\s*transcript|consolidated\s*statement\s*of\s*grades|consolidated\s*marksheet)\b", 5.0),
            (r"\b(?:cumulative\s*grade\s*point\s*average|semester\s*i|semester\s*ii)\b", 2.5),
        ],
        "timetable": [
            (r"\b(?:time\s*table|timetable|examination\s*schedule|class\s*schedule|lecture\s*schedule)\b", 5.0),
            (r"\b(?:mon|tue|wed|thu|fri|sat)\b.*\d{1,2}[:.]\d{2}", 2.5),
            (r"\b(?:venue|room\s*no|forenoon|afternoon|session)\b", 2.0),
        ],
        "fee_receipt": [
            (r"\b(?:fee\s*receipt|tuition\s*fee|receipt\s*voucher|payment\s*receipt|challan)\b", 5.0),
            (r"\b(?:amount\s*paid|payment\s*mode|transaction\s*id|utr|fee\s*details)\b", 3.0),
        ],
        "resume": [
            (r"\b(?:curriculum\s*vitae|resume)\b", 4.0),
            (r"\b(?:work\s*experience|professional\s*experience|technical\s*skills|personal\s*projects|academic\s*projects)\b", 3.0),
            (r"\b(?:education|career\s*objective|professional\s*summary)\b", 2.0),
            (r"(?:github\.com|linkedin\.com|leetcode\.com)", 2.5),
        ],
        "degree_certificate": [
            (r"\b(?:degree\s*certificate|provisional\s*degree|convocation|conferred\s+the\s+degree|bachelor\s+of|master\s+of)\b", 4.5),
            (r"\b(?:senate|chancellor|vice\s*chancellor|registrar)\b", 2.5),
        ],
        "diploma_certificate": [
            (r"\b(?:diploma\s*certificate|post\s*graduate\s*diploma|awarded\s+the\s+diploma)\b", 4.5),
        ],
        "internship_certificate": [
            (r"\b(?:internship\s*certificate|certificate\s*of\s*internship|as\s*an?\s*intern|summer\s*intern|industrial\s*training)\b", 5.0),
            (r"\b(?:stipend|supervisor|mentor|worked\s+on|internship\s+duration)\b", 2.0),
        ],
        "experience_certificate": [
            (r"\b(?:experience\s*certificate|relieving\s*letter|service\s*certificate|was\s+employed\s+with)\b", 5.0),
            (r"\b(?:designation|last\s*working\s*day|hr\s*manager|human\s*resources)\b", 2.5),
        ],
        "course_certificate": [
            (r"\b(?:course\s*completion|has\s+successfully\s+completed\s+(?:the\s+)?(?:online\s+)?course|coursera|udemy|edx|nptel|swayam)\b", 4.5),
            (r"\b(?:certificate\s*of\s*completion|verify\s+at|credential\s*id)\b", 2.5),
        ],
        "workshop_certificate": [
            (r"\b(?:workshop|hands-on\s*training|bootcamp|boot\s*camp)\b", 4.5),
            (r"\b(?:certificate\s*of\s*(?:participation|completion))\b", 2.0),
        ],
        "seminar_conference_certificate": [
            (r"\b(?:seminar|conference|symposium|colloquium|paper\s*presented|ieee\s+conference|webinar)\b", 4.5),
        ],
        "hackathon_certificate": [
            (r"\b(?:hackathon|codeathon|smart\s*india\s*hackathon|24-hour|36-hour|48-hour)\b", 5.0),
        ],
        "achievement_participation_certificate": [
            (r"\b(?:certificate\s*of\s*(?:achievement|excellence|merit|appreciation|recognition|participation))\b", 3.5),
            (r"\b(?:this\s*is\s*to\s*certify\s*that|awarded\s*to|presented\s*to|first\s*place|winner|runner)\b", 2.5),
        ],
    }

    FILENAME_BOOSTS: Dict[str, List[str]] = {
        "aadhaar": ["aadhaar", "aadhar", "uidai"],
        "pan": ["pancard", "pan_card"],
        "driving_licence": ["driving", "licence", "license"],
        "vehicle_registration_certificate": ["rc_book", "rc_card", "vehicle_rc"],
        "property_patta_document": ["patta", "chitta", "land_record"],
        "income_certificate": ["income_cert", "income_certificate"],
        "bank_passbook_document": ["passbook", "bank_statement"],
        "other_administrative_document": ["voter", "epic", "domicile", "bonafide"],
        "academic_marksheet": ["marksheet", "grade_sheet", "mark_sheet", "sslc", "hsc", "10th_mark", "12th_mark", "board_mark"],
        "semester_result": ["sem_result", "semester_result", "result"],
        "transcript": ["transcript", "consolidated"],
        "timetable": ["timetable", "time_table", "schedule"],
        "fee_receipt": ["fee_receipt", "challan", "receipt"],
        "resume": ["resume", "curriculum_vitae", "_cv", "cv_"],
        "degree_certificate": ["degree"],
        "diploma_certificate": ["diploma"],
        "internship_certificate": ["internship", "intern"],
        "experience_certificate": ["experience", "relieving"],
        "workshop_certificate": ["workshop"],
        "seminar_conference_certificate": ["seminar", "conference"],
        "hackathon_certificate": ["hackathon"],
        "course_certificate": ["course", "coursera", "nptel", "udemy"],
        "achievement_participation_certificate": ["certificate", "achievement", "award"],
    }

    def __init__(
        self,
        trained_model_path: Optional[str] = None,
        layoutlmv3_path: Optional[str] = None,
        abstention_threshold: float = 0.45,
    ):
        self.abstention_threshold = abstention_threshold
        self.trained_model = LayoutTextDocumentClassifier(trained_model_path)
        self.trained_model.load()
        if layoutlmv3_path is None:
            default_lm = os.path.join(
                os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                "models",
                "layoutlmv3_doc24",
            )
            if os.path.isfile(os.path.join(default_lm, "config.json")):
                layoutlmv3_path = default_lm
        self.layoutlmv3: Optional[LayoutLMv3DocumentClassifier] = None
        if layoutlmv3_path and os.path.exists(layoutlmv3_path):
            lm = LayoutLMv3DocumentClassifier(layoutlmv3_path)
            if lm.load(local_only=True):
                self.layoutlmv3 = lm

    def _score_page_heuristics(
        self,
        text: str,
        filename: str,
        layout_vec: np.ndarray,
    ) -> Tuple[Dict[str, float], List[str]]:
        t = text or ""
        t_low = t.lower()
        fn_low = (filename or "").lower()
        scores: Dict[str, float] = {c: 0.0 for c in DOCUMENT_CATEGORIES_24 if c != "unknown"}
        signals: List[str] = []

        for cat, kw_list in self.FILENAME_BOOSTS.items():
            if any(k in fn_low for k in kw_list):
                scores[cat] += 2.0
                signals.append(f"filename:{cat}")

        for cat, pat_list in self.CATEGORY_PATTERNS.items():
            for pat, weight in pat_list:
                flags = 0 if cat == "pan" and pat == r"\b[A-Z]{5}[0-9]{4}[A-Z]\b" else re.IGNORECASE
                if cat == "other_administrative_document" and pat == r"\b[A-Z]{3}[0-9]{7}\b":
                    flags = 0
                matches = re.findall(pat, t, flags)
                if matches:
                    scores[cat] += weight * min(len(matches), 2)
                    signals.append(f"pattern:{cat}")

        # Structural layout priors from 2D LayoutFeatureExtractor
        num_tables = float(layout_vec[1])
        table_rows = float(layout_vec[2])
        two_col = float(layout_vec[17])
        if num_tables >= 1 and table_rows >= 3:
            scores["academic_marksheet"] += 1.5
            scores["semester_result"] += 1.2
            scores["timetable"] += 1.2
            scores["fee_receipt"] += 0.8
            signals.append("layout:table_present")
        if two_col >= 1.0 and ("@" in t_low or "skills" in t_low or "education" in t_low):
            scores["resume"] += 2.0
            signals.append("layout:two_column_resume")
        if "@" in t_low and any(w in t_low for w in ["github", "linkedin", "projects", "education", "skills"]):
            scores["resume"] += 2.5

        return scores, signals[:12]

    def classify_page(
        self,
        text: str,
        page_layout: Any = None,
        filename: str = "",
        page_number: int = 1,
    ) -> PageClassification:
        layout_vec = LayoutFeatureExtractor.extract(page_layout, text=text)
        heur_scores, signals = self._score_page_heuristics(text, filename, layout_vec)

        # Normalize heuristic scores into a soft distribution
        raw_vals = np.array([heur_scores.get(c, 0.0) for c in DOCUMENT_CATEGORIES_24 if c != "unknown"], dtype=np.float64)
        cat_keys = [c for c in DOCUMENT_CATEGORIES_24 if c != "unknown"]
        max_raw = float(np.max(raw_vals)) if len(raw_vals) else 0.0
        heur_top_cat = cat_keys[int(np.argmax(raw_vals))] if max_raw > 0 else None

        combined_probs: Dict[str, float] = {}
        if max_raw > 0:
            exp_s = np.exp((raw_vals - max_raw) * 1.15)
            # Zero out zero-score categories to avoid uniform noise
            exp_s = np.where(raw_vals > 0, exp_s, 0.0)
            s_sum = float(np.sum(exp_s))
            if s_sum > 0:
                for c, p in zip(cat_keys, exp_s / s_sum):
                    combined_probs[c] = float(p)

        model_used = "layout_heuristic_v2"
        ml_applied = False
        if self.trained_model.is_loaded:
            try:
                ml_probs = self.trained_model.predict_proba(text, layout_vec)
                model_used = "hybrid_layout_tfidf_ml"
                # Only blend ML probabilities when ML knows the dominant heuristic domain
                # (e.g., do not let a 12-class academic/cert SVC suppress identity/govt heuristics)
                if max_raw >= 3.0 and heur_top_cat and ml_probs.get(heur_top_cat, 0.0) == 0.0:
                    ml_applied = False
                else:
                    ml_applied = True
                    for c in cat_keys:
                        hp = combined_probs.get(c, 0.0)
                        mp = ml_probs.get(c, 0.0)
                        combined_probs[c] = 0.50 * mp + 0.50 * hp if max_raw > 0 else mp
            except Exception as e:
                logger.warning("ML classifier inference fallback: %s", e)

        if not combined_probs or (max_raw < 1.5 and not self.trained_model.is_loaded):
            return PageClassification(
                page_number=page_number,
                predicted_class="unknown",
                confidence=0.25 if max_raw == 0 else min(0.44, 0.25 + max_raw * 0.1),
                top_candidates=[],
                evidence_signals=signals,
                layout_summary={
                    "num_blocks": int(layout_vec[0]),
                    "num_tables": int(layout_vec[1]),
                    "two_column": bool(layout_vec[17] >= 1.0),
                    "backend": model_used,
                },
            )

        sorted_cands = sorted(combined_probs.items(), key=lambda x: x[1], reverse=True)
        best_cat, best_prob = sorted_cands[0]
        runner_prob = sorted_cands[1][1] if len(sorted_cands) > 1 else 0.0

        if max_raw > 0 and not ml_applied:
            strength_cap = min(0.97, 0.45 + max_raw * 0.065)
            margin = best_prob - runner_prob
            best_prob = min(strength_cap, max(0.35, best_prob * strength_cap + margin * 0.20))
        elif max_raw >= 4.0 and heur_top_cat == best_cat:
            best_prob = max(best_prob, min(0.92, 0.45 + max_raw * 0.05))

        if (
            best_prob < self.abstention_threshold
            or len((text or "").strip()) < 15
            or (max_raw <= 0.0 and not signals and best_prob < 0.85)
        ):
            best_cat = "unknown"
            best_prob = min(float(best_prob), 0.35)

        return PageClassification(
            page_number=page_number,
            predicted_class=best_cat,
            confidence=round(float(best_prob), 4),
            top_candidates=[
                {"category": c, "probability": round(float(p), 4)}
                for c, p in sorted_cands[:5] if p > 0.01
            ],
            evidence_signals=signals,
            layout_summary={
                "num_blocks": int(layout_vec[0]),
                "num_tables": int(layout_vec[1]),
                "two_column": bool(layout_vec[17] >= 1.0),
                "backend": model_used,
            },
        )

    def classify_document(
        self,
        text: str = "",
        document_layout: Any = None,
        filename: str = "",
    ) -> DocumentClassificationResult:
        """
        Classify a single- or multi-page document.
        Detects mixed/unrelated pages and abstains to `unknown` on insufficient evidence.
        """
        pages = getattr(document_layout, "pages", None) if document_layout is not None else None
        page_preds: List[PageClassification] = []

        if pages:
            for p in pages:
                p_text = getattr(p, "reading_order_text", "") or getattr(p, "raw_text", "")
                p_num = getattr(p, "page_number", 1)
                page_preds.append(self.classify_page(p_text, page_layout=p, filename=filename if p_num == 1 else "", page_number=p_num))
        else:
            page_preds.append(self.classify_page(text, page_layout=None, filename=filename, page_number=1))

        # Aggregate across pages
        valid_preds = [p for p in page_preds if p.predicted_class != "unknown"]
        mixed_alerts: List[str] = []
        is_mixed = False

        if not valid_preds:
            doc_class = "unknown"
            doc_conf = max((p.confidence for p in page_preds), default=0.25)
        else:
            # Vote weighted by confidence
            vote_weights: Dict[str, float] = {}
            for p in valid_preds:
                vote_weights[p.predicted_class] = vote_weights.get(p.predicted_class, 0.0) + p.confidence
            distinct_classes = set(p.predicted_class for p in valid_preds)
            # Multi-page resume or multi-page marksheet/transcript is consistent; unrelated combos trigger mixed alert
            academic_family = {"academic_marksheet", "semester_result", "transcript"}
            if len(distinct_classes) > 1 and not distinct_classes.issubset(academic_family):
                is_mixed = True
                mixed_alerts.append(
                    f"Multiple document types detected across pages: {', '.join(sorted(distinct_classes))}"
                )

            doc_class = max(vote_weights.items(), key=lambda x: x[1])[0]
            matching = [p.confidence for p in valid_preds if p.predicted_class == doc_class]
            doc_conf = float(np.mean(matching))
            if is_mixed:
                doc_conf = min(doc_conf, 0.72)

        node = IndianDocumentTaxonomy.get_node(doc_class) or IndianDocumentTaxonomy.NODES["unknown"]
        requires_review = (doc_class == "unknown") or (doc_conf < 0.70) or is_mixed

        backend = "hybrid_layout_tfidf_ml" if self.trained_model.is_loaded else "layout_heuristic_v2"
        img_path = getattr(document_layout, "file_path", None) if document_layout is not None else None
        is_raster = bool(img_path and str(img_path).lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp")) and os.path.isfile(str(img_path)))

        # Optional multimodal LayoutLMv3 24-class fusion on raster images
        if is_raster and self.layoutlmv3 is not None and self.layoutlmv3.is_loaded and document_layout is not None:
            try:
                from PIL import Image
                p0 = document_layout.pages[0] if getattr(document_layout, "pages", None) else None
                words, norm_boxes = [], []
                if p0 is not None:
                    for blk in getattr(p0, "blocks", []) or []:
                        bw = getattr(blk, "words", None) or []
                        if bw:
                            for w in bw:
                                wt = str(getattr(w, "text", "") or "").strip()
                                nb = getattr(w, "norm_bbox", None)
                                if wt and nb and len(nb) >= 4:
                                    words.append(wt)
                                    norm_boxes.append(nb[:4])
                        elif getattr(blk, "text", None) and getattr(blk, "norm_bbox", None):
                            for tok in str(blk.text).split():
                                words.append(tok)
                                norm_boxes.append(blk.norm_bbox[:4])
                if words:
                    pil_img = Image.open(str(img_path)).convert("RGB")
                    lm_pred = self.layoutlmv3.predict_page(pil_img, words, norm_boxes)
                    if lm_pred and lm_pred["predicted_class"] != "unknown":
                        lm_cat = lm_pred["predicted_class"]
                        lm_conf = float(lm_pred["confidence"])
                        if doc_class == "unknown" or (lm_conf >= 0.72 and doc_conf < 0.75):
                            doc_class = lm_cat
                            doc_conf = max(doc_conf, lm_conf)
                            node = IndianDocumentTaxonomy.get_node(doc_class) or node
                            requires_review = (doc_class == "unknown") or (doc_conf < 0.70) or is_mixed
                        backend = f"{backend}+layoutlmv3"
            except Exception:
                pass

        # Optional YOLO11 Indian ID visual classifier fusion when unknown/low-conf or ID-domain image
        id_domain = {"aadhaar", "pan", "driving_licence", "other_administrative_document", "unknown"}
        if is_raster and (doc_class in id_domain or doc_conf < 0.68):
            try:
                from ml.extraction.indian_id_vision import get_indian_id_vision_pipeline

                yolo_res = get_indian_id_vision_pipeline().classify_image(str(img_path))
                if yolo_res and float(yolo_res["confidence"]) >= 0.72:
                    y_cat = yolo_res["predicted_class"]
                    y_conf = float(yolo_res["confidence"])
                    if doc_class == "unknown" or doc_conf < 0.72 or y_cat == doc_class:
                        doc_class = y_cat
                        doc_conf = max(doc_conf, y_conf) if y_cat == doc_class else y_conf
                        node = IndianDocumentTaxonomy.get_node(doc_class) or node
                        requires_review = (doc_class == "unknown") or (doc_conf < 0.70) or is_mixed
                    backend = f"{backend}+yolo11_id"
            except Exception:
                pass

        return DocumentClassificationResult(
            predicted_class=node.code,
            display_label=node.display_name,
            schema_family=node.schema_family,
            confidence=round(float(doc_conf), 4),
            requires_review=requires_review,
            is_mixed_document=is_mixed,
            mixed_page_alerts=mixed_alerts,
            page_predictions=page_preds,
            classifier_version=CLASSIFIER_VERSION,
            model_backend=backend,
            prediction_metadata={
                "page_count": len(page_preds),
                "abstention_threshold": self.abstention_threshold,
                "taxonomy_domain": node.domain,
            },
        )
