"""
CertiNexus AI — Unified Spatial Key-Value & Line-Item KIE Module (FUNSD + CORD-v2)

Provides:
1. Unified 15-tag BIO schema mapping FUNSD (HEADER/QUESTION/ANSWER) and
   CORD-v2 (menu.* line items + sub_total/total summary rows) into one
   marksheet-compatible ontology.
2. Rich 28-feature contextual spatial feature extraction (token box geometry,
   lexical patterns, left/right/up/down neighbor context, same-row density)
   shared cleanly between training (`train_document_extractor.py`) and
   production inference (`LayoutMarksheetExtractor`).
3. Runtime `UnifiedMarksheetKIEPredictor` supporting:
   - Fine-tuned multimodal `LayoutLMv3ForTokenClassification` (`ml/models/layoutlmv3_kie/`)
   - Contextual spatial `HistGradientBoostingClassifier` (`ml/models/production/form_spatial_kv_tagger.joblib`)
4. Spatial decoders that link `KEY -> VALUE` spans and group `LINE_CODE` /
   `LINE_NAME` / `LINE_VAL` rows separately from `SUMMARY_VAL` totals.
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np

logger = logging.getLogger("certinexus.spatial_kie")


def load_jsonl(path: str) -> List[Dict[str, Any]]:
    """Safely load all non-empty JSON objects from a `.jsonl` file."""
    if not path or not os.path.isfile(path):
        return []
    rows: List[Dict[str, Any]] = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                rows.append(json.loads(line))
            except Exception:
                continue
    return rows

KIE_LABELS: List[str] = [
    "O",
    "B-HEADER",
    "I-HEADER",
    "B-KEY",
    "I-KEY",
    "B-VALUE",
    "I-VALUE",
    "B-LINE_CODE",
    "I-LINE_CODE",
    "B-LINE_NAME",
    "I-LINE_NAME",
    "B-LINE_VAL",
    "I-LINE_VAL",
    "B-SUMMARY_VAL",
    "I-SUMMARY_VAL",
]
KIE_LABEL2ID: Dict[str, int] = {lbl: idx for idx, lbl in enumerate(KIE_LABELS)}
KIE_ID2LABEL: Dict[int, str] = {idx: lbl for idx, lbl in enumerate(KIE_LABELS)}

# CORD label category -> unified entity base type
_CORD_LINE_CODE_LABELS = {"menu.cnt", "menu.num", "menu.sub.cnt"}
_CORD_LINE_NAME_LABELS = {"menu.nm", "menu.sub.nm", "menu.etc", "menu.vatyn"}
_CORD_LINE_VAL_LABELS = {
    "menu.price",
    "menu.unitprice",
    "menu.itemsubtotal",
    "menu.discountprice",
    "menu.sub.price",
    "menu.sub.unitprice",
    "menu.sub.etc",
}


def map_funsd_label_to_kie(raw_label: str) -> str:
    """Map FUNSD BIO tag to unified KIE BIO tag."""
    lbl = (raw_label or "O").upper().strip()
    if lbl == "B-HEADER":
        return "B-HEADER"
    if lbl == "I-HEADER":
        return "I-HEADER"
    if lbl == "B-QUESTION":
        return "B-KEY"
    if lbl == "I-QUESTION":
        return "I-KEY"
    if lbl == "B-ANSWER":
        return "B-VALUE"
    if lbl == "I-ANSWER":
        return "I-VALUE"
    return "O"


def map_cord_label_to_kie_base(raw_label: str) -> str:
    """Map raw CORD-v2 entity category to unified base entity type."""
    lbl = (raw_label or "O").lower().strip()
    if lbl in _CORD_LINE_CODE_LABELS:
        return "LINE_CODE"
    if lbl in _CORD_LINE_NAME_LABELS:
        return "LINE_NAME"
    if lbl in _CORD_LINE_VAL_LABELS or lbl.startswith("menu."):
        return "LINE_VAL"
    if lbl.startswith("total.") or lbl.startswith("sub_total.") or lbl.startswith("subtotal."):
        return "SUMMARY_VAL"
    if lbl == "void_menu.nm":
        return "LINE_NAME"
    if lbl.startswith("void_menu."):
        return "LINE_VAL"
    return "O"


def convert_sample_to_unified_bio(rec: Dict[str, Any]) -> Tuple[List[str], List[List[float]], List[str]]:
    """
    Convert any canonical FUNSD / XFUND / CORD / SROIE record into aligned
    `(words, norm_bboxes, unified_bio_labels)`.
    """
    words: List[str] = []
    bboxes: List[List[float]] = []
    tags: List[str] = []

    src = str(rec.get("source_dataset") or "").lower()
    prev_cord_raw: Optional[str] = None
    prev_y_center: Optional[float] = None

    for box in rec.get("bounding_boxes") or []:
        txt = str(box.get("text") or "").strip()
        if not txt:
            continue
        nb = box.get("norm_bbox") or [0.0, 0.0, 0.0, 0.0]
        if len(nb) < 4:
            continue
        x0, y0, x1, y1 = [max(0.0, min(1.0, float(v))) for v in nb[:4]]
        if x1 < x0:
            x0, x1 = x1, x0
        if y1 < y0:
            y0, y1 = y1, y0

        raw_lbl = str(box.get("label") or "O").strip()
        if "cord" in src or "." in raw_lbl:
            base = map_cord_label_to_kie_base(raw_lbl)
            if base == "O":
                bio = "O"
            else:
                yc = 0.5 * (y0 + y1)
                same_span = (
                    prev_cord_raw == raw_lbl
                    and prev_y_center is not None
                    and abs(yc - prev_y_center) <= 0.025
                )
                bio = f"{'I' if same_span else 'B'}-{base}"
            prev_cord_raw = raw_lbl
            prev_y_center = 0.5 * (y0 + y1)
        elif raw_lbl.upper().startswith(("B-", "I-")) or raw_lbl.upper() == "O":
            bio = map_funsd_label_to_kie(raw_lbl)
            if bio not in KIE_LABEL2ID:
                bio = "O"
        else:
            # Generic fallback e.g. SROIE entity fields
            up = raw_lbl.upper()
            if "TOTAL" in up:
                bio = "B-SUMMARY_VAL"
            elif up in ("COMPANY", "HEADER"):
                bio = "B-HEADER"
            elif up != "O":
                bio = "B-VALUE"
            else:
                bio = "O"

        words.append(txt)
        bboxes.append([x0, y0, x1, y1])
        tags.append(bio)

    return words, bboxes, tags


def _clamp01(v: float) -> float:
    return max(0.0, min(1.0, float(v)))


def extract_contextual_token_features(
    words: List[str],
    bboxes: List[List[float]],
) -> np.ndarray:
    """
    Extract 28 geometric, lexical, and 2D neighbor features per token.
    Invariant to image resolution because bboxes are normalized to [0..1].
    """
    n = len(words)
    if n == 0:
        return np.zeros((0, 28), dtype=np.float32)

    cx = np.array([0.5 * (b[0] + b[2]) for b in bboxes], dtype=np.float32)
    cy = np.array([0.5 * (b[1] + b[3]) for b in bboxes], dtype=np.float32)
    bw = np.array([max(1e-4, b[2] - b[0]) for b in bboxes], dtype=np.float32)
    bh = np.array([max(1e-4, b[3] - b[1]) for b in bboxes], dtype=np.float32)

    feats = np.zeros((n, 28), dtype=np.float32)
    for i, (tok, bb) in enumerate(zip(words, bboxes)):
        x0, y0, x1, y1 = bb[:4]
        w = float(bw[i])
        h = float(bh[i])
        cxi = float(cx[i])
        cyi = float(cy[i])

        t_clean = tok.strip()
        length = max(len(t_clean), 1)
        digit_cnt = sum(c.isdigit() for c in t_clean)
        alpha_cnt = sum(c.isalpha() for c in t_clean)
        upper_cnt = sum(c.isupper() for c in t_clean)

        is_decimal = 1.0 if re.fullmatch(r"[\$€£₹]?\d[\d,]*([.,]\d{1,2})?", t_clean) else 0.0
        has_colon = 1.0 if ":" in t_clean else 0.0
        ends_colon = 1.0 if t_clean.endswith((":", "-")) else 0.0
        is_mark_or_code = 1.0 if re.fullmatch(r"[A-Z]{2,5}\d{2,5}", t_clean) else 0.0
        is_total_kw = 1.0 if t_clean.lower().strip(":") in {
            "total", "subtotal", "sub-total", "grand", "cgpa", "sgpa", "gpa", "tax", "cash", "amount", "aggregate"
        } else 0.0
        is_key_kw = 1.0 if t_clean.lower().strip(":.") in {
            "name", "roll", "register", "reg", "no", "number", "date", "dob", "birth", "semester",
            "sem", "result", "degree", "course", "branch", "institution", "university", "board",
            "year", "month", "guardian", "father", "mother", "candidate", "student", "email", "phone"
        } else 0.0

        # Same-row / vertical neighbor context using normalized coordinates
        same_row_mask = np.abs(cy - cyi) <= max(0.014, h * 0.75)
        same_row_indices = np.where(same_row_mask)[0]
        row_token_count = float(len(same_row_indices))
        row_digit_tokens = sum(
            1 for idx in same_row_indices if idx != i and any(c.isdigit() for c in words[idx])
        )
        row_digit_ratio = float(row_digit_tokens) / max(1.0, row_token_count - 1.0)

        # Nearest token strictly to the left on same row
        left_cands = [idx for idx in same_row_indices if cx[idx] < cxi - 1e-4]
        if left_cands:
            li = max(left_cands, key=lambda idx: bboxes[idx][2])
            dx_left = _clamp01(x0 - bboxes[li][2])
            left_ends_colon = 1.0 if words[li].strip().endswith((":", "-")) else 0.0
            left_is_alpha = 1.0 if words[li].strip().rstrip(":.").isalpha() else 0.0
            left_is_num = 1.0 if any(c.isdigit() for c in words[li]) else 0.0
        else:
            dx_left = 1.0
            left_ends_colon = 0.0
            left_is_alpha = 0.0
            left_is_num = 0.0

        # Nearest token strictly to the right on same row
        right_cands = [idx for idx in same_row_indices if cx[idx] > cxi + 1e-4]
        if right_cands:
            ri = min(right_cands, key=lambda idx: bboxes[idx][0])
            dx_right = _clamp01(bboxes[ri][0] - x1)
            right_is_num = 1.0 if any(c.isdigit() for c in words[ri]) else 0.0
            right_is_colon = 1.0 if words[ri].strip().startswith(":") else 0.0
        else:
            dx_right = 1.0
            right_is_num = 0.0
            right_is_colon = 0.0

        # Vertical column neighbor alignment (same X overlap or |dx_center| < 0.08)
        col_mask = np.abs(cx - cxi) <= 0.08
        up_cands = [idx for idx in np.where(col_mask)[0] if cy[idx] < cyi - 0.005]
        down_cands = [idx for idx in np.where(col_mask)[0] if cy[idx] > cyi + 0.005]
        dy_up = _clamp01(y0 - bboxes[max(up_cands, key=lambda idx: cy[idx])][3]) if up_cands else 1.0
        dy_down = _clamp01(bboxes[min(down_cands, key=lambda idx: cy[idx])][1] - y1) if down_cands else 1.0

        feats[i] = [
            x0,
            y0,
            x1,
            y1,
            w,
            h,
            cxi,
            cyi,
            min(w / h, 25.0),
            min(float(length) / 30.0, 1.0),
            float(digit_cnt) / length,
            float(alpha_cnt) / length,
            float(upper_cnt) / length,
            is_decimal,
            has_colon,
            ends_colon,
            is_mark_or_code,
            is_total_kw,
            is_key_kw,
            min(row_token_count / 15.0, 1.0),
            row_digit_ratio,
            dx_left,
            left_ends_colon,
            left_is_alpha,
            left_is_num,
            dx_right,
            right_is_num,
            0.5 * (dy_up + dy_down) + 0.01 * right_is_colon,
        ]

    return feats


def _merge_bio_spans(
    words: List[str],
    bboxes: List[List[float]],
    labels: List[str],
    confidences: Optional[List[float]] = None,
) -> List[Dict[str, Any]]:
    """Group contiguous BIO tags into typed spatial spans."""
    spans: List[Dict[str, Any]] = []
    cur: Optional[Dict[str, Any]] = None

    for idx, (w, bb, lbl) in enumerate(zip(words, bboxes, labels)):
        conf = float(confidences[idx]) if confidences and idx < len(confidences) else 0.75
        if lbl == "O" or "-" not in lbl:
            if cur is not None:
                spans.append(cur)
                cur = None
            continue

        prefix, ent_type = lbl.split("-", 1)
        same_line = (
            cur is not None
            and cur["type"] == ent_type
            and abs((0.5 * (bb[1] + bb[3])) - cur["_last_yc"]) <= 0.032
            and (bb[0] - cur["norm_bbox"][2]) <= 0.14
        )
        if prefix == "I" and cur is not None and same_line:
            cur["tokens"].append(w)
            cur["norm_bbox"] = [
                min(cur["norm_bbox"][0], bb[0]),
                min(cur["norm_bbox"][1], bb[1]),
                max(cur["norm_bbox"][2], bb[2]),
                max(cur["norm_bbox"][3], bb[3]),
            ]
            cur["confs"].append(conf)
            cur["_last_yc"] = 0.5 * (bb[1] + bb[3])
        else:
            if cur is not None:
                spans.append(cur)
            cur = {
                "type": ent_type,
                "tokens": [w],
                "norm_bbox": list(bb[:4]),
                "confs": [conf],
                "_last_yc": 0.5 * (bb[1] + bb[3]),
            }

    if cur is not None:
        spans.append(cur)

    for sp in spans:
        sp["text"] = " ".join(sp["tokens"]).strip()
        sp["confidence"] = round(float(sum(sp["confs"]) / max(len(sp["confs"]), 1)), 4)
        sp.pop("_last_yc", None)
        sp.pop("confs", None)
    return spans


def link_spatial_key_values_and_rows(
    words: List[str],
    bboxes: List[List[float]],
    labels: List[str],
    confidences: Optional[List[float]] = None,
) -> Dict[str, Any]:
    """
    Turn token-level KIE BIO predictions into:
    - `key_value_pairs`: linked `(key, value, confidence)` pairs via 2D spatial proximity
    - `line_item_rows`: clustered subject/item rows separated from summary totals
    - `summary_items`: detected summary/total rows (`SUMMARY_VAL`)
    - `headers`: document title/header spans
    """
    spans = _merge_bio_spans(words, bboxes, labels, confidences)

    headers = [s for s in spans if s["type"] == "HEADER"]
    key_spans = [s for s in spans if s["type"] == "KEY"]
    val_spans = [s for s in spans if s["type"] in ("VALUE", "SUMMARY_VAL")]

    # Spatial KEY -> VALUE pairing (prefer same-row right neighbor, then column-aligned below)
    used_vals = set()
    kv_pairs: List[Dict[str, Any]] = []
    for ks in key_spans:
        kx0, ky0, kx1, ky1 = ks["norm_bbox"]
        kyc = 0.5 * (ky0 + ky1)
        kxc = 0.5 * (kx0 + kx1)
        kh = max(0.015, ky1 - ky0)

        best_idx = None
        best_dist = 1e9
        for vi, vs in enumerate(val_spans):
            if vi in used_vals:
                continue
            vx0, vy0, vx1, vy1 = vs["norm_bbox"]
            vyc = 0.5 * (vy0 + vy1)
            vxc = 0.5 * (vx0 + vx1)

            dy = vyc - kyc
            dx = vx0 - kx1
            # Same-row to the right
            if abs(dy) <= max(0.028, kh * 1.4) and -0.02 <= dx <= 0.45:
                dist = max(0.0, dx) + 2.5 * abs(dy)
            # Directly below within similar horizontal column
            elif 0.0 < dy <= max(0.06, kh * 3.0) and abs(vxc - kxc) <= 0.16:
                dist = 0.18 + dy + 1.2 * abs(vxc - kxc)
            else:
                continue

            if dist < best_dist:
                best_dist = dist
                best_idx = vi

        if best_idx is not None:
            used_vals.add(best_idx)
            vs = val_spans[best_idx]
            kv_pairs.append({
                "key": ks["text"].rstrip(":").strip(),
                "value": vs["text"],
                "key_bbox": ks["norm_bbox"],
                "value_bbox": vs["norm_bbox"],
                "confidence": round(min(ks["confidence"], vs["confidence"]), 4),
            })

    # Cluster line-item tokens (LINE_CODE, LINE_NAME, LINE_VAL) by Y-row while isolating SUMMARY_VAL
    line_tokens: List[Dict[str, Any]] = []
    summary_spans = [s for s in spans if s["type"] == "SUMMARY_VAL"]
    for idx, (w, bb, lbl) in enumerate(zip(words, bboxes, labels)):
        if lbl == "O" or "-" not in lbl:
            continue
        ent_type = lbl.split("-", 1)[1]
        if ent_type in ("LINE_CODE", "LINE_NAME", "LINE_VAL"):
            line_tokens.append({
                "text": w,
                "bbox": bb,
                "yc": 0.5 * (bb[1] + bb[3]),
                "xc": 0.5 * (bb[0] + bb[2]),
                "type": ent_type,
                "conf": float(confidences[idx]) if confidences and idx < len(confidences) else 0.75,
            })

    line_rows: List[List[Dict[str, Any]]] = []
    for lt in sorted(line_tokens, key=lambda t: (t["yc"], t["xc"])):
        if not line_rows or abs(lt["yc"] - line_rows[-1][0]["yc"]) > 0.022:
            line_rows.append([lt])
        else:
            line_rows[-1].append(lt)

    structured_rows: List[Dict[str, Any]] = []
    for row in line_rows:
        row_sorted = sorted(row, key=lambda t: t["xc"])
        codes = [t["text"] for t in row_sorted if t["type"] == "LINE_CODE"]
        names = [t["text"] for t in row_sorted if t["type"] == "LINE_NAME"]
        vals = [t["text"] for t in row_sorted if t["type"] == "LINE_VAL"]
        if names or (codes and vals):
            structured_rows.append({
                "codes": codes,
                "name": " ".join(names).strip(),
                "values": vals,
                "raw_text": " ".join(t["text"] for t in row_sorted),
                "confidence": round(float(sum(t["conf"] for t in row_sorted) / len(row_sorted)), 4),
            })

    return {
        "spans": spans,
        "headers": [h["text"] for h in headers],
        "key_value_pairs": kv_pairs,
        "line_item_rows": structured_rows,
        "summary_items": [s["text"] for s in summary_spans],
    }


class UnifiedMarksheetKIEPredictor:
    """
    Singleton-cached inference wrapper loading:
    1. Fine-tuned `LayoutLMv3ForTokenClassification` (`ml/models/layoutlmv3_kie/`) when available
    2. Contextual `HistGradientBoostingClassifier` (`ml/models/production/form_spatial_kv_tagger.joblib`)
    """

    def __init__(self, root_dir: Optional[str] = None):
        self.root_dir = root_dir or os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "..")
        )
        self.spatial_model_path = os.path.join(
            self.root_dir, "ml", "models", "production", "form_spatial_kv_tagger.joblib"
        )
        self.layoutlmv3_dir = os.path.join(self.root_dir, "ml", "models", "layoutlmv3_kie")

        self._spatial_bundle: Optional[Dict[str, Any]] = None
        self._spatial_loaded = False

        self._lm_model = None
        self._lm_processor = None
        self._lm_id2label: Dict[int, str] = {}
        self._lm_device = "cpu"
        self._lm_checked = False

    def _ensure_spatial_loaded(self) -> bool:
        if self._spatial_loaded:
            return self._spatial_bundle is not None
        self._spatial_loaded = True
        if os.path.isfile(self.spatial_model_path):
            try:
                bundle = joblib.load(self.spatial_model_path)
                if isinstance(bundle, dict) and bundle.get("feature_version") == 2:
                    self._spatial_bundle = bundle
            except Exception as e:
                logger.warning("Could not load spatial KIE bundle: %s", e)
        return self._spatial_bundle is not None

    def _ensure_layoutlmv3_loaded(self) -> bool:
        if self._lm_checked:
            return self._lm_model is not None
        self._lm_checked = True
        if not os.path.isdir(self.layoutlmv3_dir):
            return False
        cfg_file = os.path.join(self.layoutlmv3_dir, "config.json")
        if not os.path.isfile(cfg_file):
            return False
        try:
            import torch
            from transformers import LayoutLMv3ForTokenClassification, LayoutLMv3Processor

            self._lm_device = "cuda" if torch.cuda.is_available() else "cpu"
            self._lm_processor = LayoutLMv3Processor.from_pretrained(
                self.layoutlmv3_dir, apply_ocr=False, local_files_only=True
            )
            self._lm_model = LayoutLMv3ForTokenClassification.from_pretrained(
                self.layoutlmv3_dir, local_files_only=True
            )
            self._lm_model.to(self._lm_device)
            self._lm_model.eval()
            self._lm_id2label = {int(k): str(v) for k, v in self._lm_model.config.id2label.items()}
            logger.info("Loaded trained LayoutLMv3 KIE model on %s", self._lm_device)
            return True
        except Exception as e:
            logger.info("LayoutLMv3 KIE checkpoint not used (%s); using spatial model fallback.", e)
            self._lm_model = None
            return False

    def predict_tokens(
        self,
        words: List[str],
        norm_bboxes: List[List[float]],
        image_path: Optional[str] = None,
    ) -> Tuple[List[str], List[float], str]:
        """Predict BIO tags + confidences per word using LayoutLMv3 (if image available) or spatial KIE."""
        if not words or len(words) != len(norm_bboxes):
            return [], [], "none"

        if image_path and os.path.isfile(image_path) and self._ensure_layoutlmv3_loaded():
            try:
                import torch
                from PIL import Image

                img = Image.open(image_path).convert("RGB")
                boxes_1000 = [
                    [
                        max(0, min(1000, int(round(b[0] * 1000)))),
                        max(0, min(1000, int(round(b[1] * 1000)))),
                        max(max(0, min(1000, int(round(b[0] * 1000)))), min(1000, int(round(b[2] * 1000)))),
                        max(max(0, min(1000, int(round(b[1] * 1000)))), min(1000, int(round(b[3] * 1000)))),
                    ]
                    for b in norm_bboxes
                ]
                # Chunk into windows of up to 350 words so long marksheets don't truncate bottom tables
                pred_labels = ["O"] * len(words)
                pred_confs = [0.0] * len(words)
                chunk_size = 320
                for start in range(0, len(words), chunk_size):
                    end = min(len(words), start + chunk_size)
                    enc = self._lm_processor(
                        img,
                        words[start:end],
                        boxes=boxes_1000[start:end],
                        truncation=True,
                        max_length=512,
                        padding="max_length",
                        return_tensors="pt",
                    )
                    word_ids = enc.word_ids(batch_index=0)
                    tensors = {k: v.to(self._lm_device) for k, v in enc.items()}
                    with torch.no_grad():
                        logits = self._lm_model(**tensors).logits
                        probs = torch.softmax(logits, dim=-1).cpu().numpy()[0]

                    seen_word_ids = set()
                    for seq_idx, wid in enumerate(word_ids):
                        if wid is None or wid in seen_word_ids:
                            continue
                        seen_word_ids.add(wid)
                        orig_idx = start + wid
                        if orig_idx < len(words):
                            cls_id = int(np.argmax(probs[seq_idx]))
                            pred_labels[orig_idx] = self._lm_id2label.get(cls_id, "O")
                            pred_confs[orig_idx] = float(probs[seq_idx, cls_id])
                return pred_labels, pred_confs, "layoutlmv3_kie"
            except Exception as e:
                logger.warning("LayoutLMv3 KIE inference error, falling back to spatial model: %s", e)

        if self._ensure_spatial_loaded() and self._spatial_bundle is not None:
            clf = self._spatial_bundle["model"]
            id2lbl = self._spatial_bundle["id2label"]
            feats = extract_contextual_token_features(words, norm_bboxes)
            probs = clf.predict_proba(feats)
            cls_ids = np.argmax(probs, axis=1)
            confs = np.max(probs, axis=1)
            labels = [id2lbl.get(int(c), "O") for c in cls_ids]
            return labels, [float(c) for c in confs], "spatial_hgbt_kie"

        return ["O"] * len(words), [0.0] * len(words), "none"

    def extract_from_document_layout(self, document_layout: Any) -> Dict[str, Any]:
        """Extract tokens+bboxes from a `DocumentLayout` object and run unified KIE decoding."""
        if document_layout is None:
            return {"key_value_pairs": [], "line_item_rows": [], "summary_items": [], "headers": [], "backend": "none"}

        words: List[str] = []
        bboxes: List[List[float]] = []
        blocks = getattr(document_layout, "all_blocks", []) or []

        for blk in blocks:
            blk_words = getattr(blk, "words", None) or []
            if blk_words:
                for bw in blk_words:
                    wt = str(getattr(bw, "text", "") or "").strip()
                    nb = getattr(bw, "norm_bbox", None)
                    if wt and nb and len(nb) >= 4:
                        words.append(wt)
                        bboxes.append([_clamp01(v) for v in nb[:4]])
            else:
                btxt = str(getattr(blk, "text", "") or "").strip()
                nb = getattr(blk, "norm_bbox", None)
                if not btxt or not nb or len(nb) < 4:
                    continue
                parts = btxt.split()
                if not parts:
                    continue
                bx0, by0, bx1, by1 = [_clamp01(v) for v in nb[:4]]
                total_chars = max(1, sum(len(p) for p in parts))
                cur_x = bx0
                span_w = max(1e-4, bx1 - bx0)
                for p in parts:
                    frac = len(p) / total_chars
                    nx1 = min(bx1, cur_x + span_w * frac)
                    words.append(p)
                    bboxes.append([cur_x, by0, max(cur_x + 1e-4, nx1), by1])
                    cur_x = nx1

        if not words:
            return {"key_value_pairs": [], "line_item_rows": [], "summary_items": [], "headers": [], "backend": "none"}

        img_path = getattr(document_layout, "file_path", None)
        if img_path and not str(img_path).lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff")):
            img_path = None

        labels, confs, backend = self.predict_tokens(words, bboxes, image_path=img_path)
        decoded = link_spatial_key_values_and_rows(words, bboxes, labels, confs)
        decoded["backend"] = backend
        decoded["token_count"] = len(words)
        return decoded


_GLOBAL_KIE_PREDICTOR: Optional[UnifiedMarksheetKIEPredictor] = None


def get_unified_kie_predictor() -> UnifiedMarksheetKIEPredictor:
    global _GLOBAL_KIE_PREDICTOR
    if _GLOBAL_KIE_PREDICTOR is None:
        _GLOBAL_KIE_PREDICTOR = UnifiedMarksheetKIEPredictor()
    return _GLOBAL_KIE_PREDICTOR


def enrich_marksheet_with_kie(
    fields: Dict[str, Any],
    confidences: Dict[str, float],
    provenance: Dict[str, str],
    warnings: List[str],
    document_layout: Any,
    clean_name_fn: Optional[Any] = None,
) -> None:
    """
    Use the trained FUNSD+CORD KIE predictor to fill missing spatial key-value fields
    and reconstruct borderless subject line-item rows (without overwriting already-verified
    regex/table extractions).
    """
    if document_layout is None:
        return

    predictor = get_unified_kie_predictor()
    kie = predictor.extract_from_document_layout(document_layout)
    backend = kie.get("backend", "none")
    if backend == "none":
        return

    provenance["kie_pipeline"] = (
        f"{backend} (kv={len(kie.get('key_value_pairs') or [])}, "
        f"rows={len(kie.get('line_item_rows') or [])}, "
        f"summary={len(kie.get('summary_items') or [])})"
    )

    # 1. Link spatial KEY -> VALUE pairs for missing scalar fields
    kv_candidates: List[Dict[str, Any]] = list(kie.get("key_value_pairs") or [])
    # Supplement with colon-delimited lines from layout blocks when neural/spatial model missed multi-word label
    for blk in getattr(document_layout, "all_blocks", []) or []:
        btxt = str(getattr(blk, "text", "") or "").strip()
        if ":" in btxt:
            k_part, v_part = btxt.split(":", 1)
            k_part, v_part = k_part.strip(), v_part.strip()
            if 2 <= len(k_part) <= 40 and 2 <= len(v_part) <= 80:
                kv_candidates.append({"key": k_part, "value": v_part, "confidence": 0.78})

    for kv in kv_candidates:
        k_low = kv["key"].lower().strip()
        val = kv["value"].strip()
        conf = round(min(0.90, max(0.55, float(kv.get("confidence", 0.72)))), 4)
        if not val:
            continue

        if fields.get("register_number") is None and re.search(
            r"\b(?:reg(?:ister)?|roll|seat|prn|enrol|hall\s*ticket)\b", k_low
        ):
            cand = re.sub(r"[^A-Za-z0-9/\-]", "", val)
            if len(cand) >= 5 and any(c.isdigit() for c in cand):
                fields["register_number"] = cand
                confidences["register_number"] = conf
                provenance["register_number"] = f"{kv['key']}: {val}"

        elif fields.get("student_name") is None and re.search(
            r"\b(?:student\s*name|candidate\s*name|name\s*of\s*(?:the\s*)?(?:student|candidate)|pupil\s*name|examinee|^name$)\b",
            k_low,
        ):
            cleaned = clean_name_fn(val) if clean_name_fn else val.title()
            if cleaned and len(cleaned) >= 3:
                fields["student_name"] = cleaned
                confidences["student_name"] = conf
                provenance["student_name"] = f"{kv['key']}: {val}"

        elif fields.get("university_board") is None and re.search(
            r"\b(?:university|board|institution|school|college|examining\s*body)\b", k_low
        ):
            if len(val) >= 4:
                fields["university_board"] = val
                confidences["university_board"] = conf
                provenance["university_board"] = f"{kv['key']}: {val}"

        elif fields.get("sgpa") is None and "sgpa" in k_low:
            m = re.search(r"\b(\d{1,2}(?:\.\d{1,2})?)\b", val)
            if m and 0.0 < float(m.group(1)) <= 10.0:
                fields["sgpa"] = round(float(m.group(1)), 2)
                confidences["sgpa"] = conf

        elif fields.get("cgpa") is None and "cgpa" in k_low:
            m = re.search(r"\b(\d{1,2}(?:\.\d{1,2})?)\b", val)
            if m and 0.0 < float(m.group(1)) <= 10.0:
                fields["cgpa"] = round(float(m.group(1)), 2)
                confidences["cgpa"] = conf

        elif fields.get("result") is None and re.search(r"\b(?:result|status)\b", k_low):
            m = re.search(r"\b(PASS(?:ED)?|FAIL(?:ED)?|COMPLETED|PROMOTED|WITHHELD|RA)\b", val, re.IGNORECASE)
            if m:
                up = m.group(1).upper()
                fields["result"] = "PASS" if up.startswith("PASS") else ("FAIL" if up.startswith("FAIL") else up)
                confidences["result"] = conf

        elif fields.get("semester") is None and re.search(r"\b(?:semester|sem)\b", k_low):
            m = re.search(r"\b([IVX1-8]+)\b", val, re.IGNORECASE)
            if m:
                fields["semester"] = m.group(1).upper()
                confidences["semester"] = conf

    # Header fallback for university/board
    if fields.get("university_board") is None:
        for hdr in kie.get("headers") or []:
            if re.search(
                r"\b(?:university|board|sslc|hsc|secondary|cbse|icse|matriculation|institute|directorate)\b",
                hdr,
                re.IGNORECASE,
            ) and len(hdr) >= 6:
                fields["university_board"] = hdr.strip()
                confidences["university_board"] = 0.78
                provenance["university_board"] = hdr.strip()
                break

    # 2. Borderless line-item reconstruction when table extraction yielded 0 subjects
    if not fields.get("subjects"):
        reconstructed: List[Dict[str, Any]] = []
        summary_lower = {s.lower() for s in (kie.get("summary_items") or [])}
        skip_kw = re.compile(r"\b(?:grand\s*total|sub\s*total|total\s*marks|sgpa|cgpa|percentage|date\s*of\s*birth)\b", re.IGNORECASE)

        for row in kie.get("line_item_rows") or []:
            raw = row.get("raw_text", "")
            if not raw or skip_kw.search(raw) or raw.lower() in summary_lower:
                continue

            subj_name = re.sub(r"^\d+[\.)\s]+", "", row.get("name", "")).strip()
            codes = row.get("codes") or []
            subj_code = next(
                (c for c in codes if re.fullmatch(r"[A-Za-z]{2,5}\d{2,5}", c)),
                codes[0] if codes and re.fullmatch(r"\d{2,5}", codes[0]) else None,
            )

            # Parse numeric marks cleanly out of LINE_VAL tokens
            nums: List[int] = []
            grade: Optional[str] = None
            row_res: Optional[str] = None
            for vt in row.get("values") or []:
                clean_vt = vt.strip().upper()
                if clean_vt in ("PASS", "P", "FAIL", "F", "RA", "AB"):
                    row_res = "PASS" if clean_vt in ("PASS", "P") else ("FAIL" if clean_vt in ("FAIL", "F") else clean_vt)
                elif clean_vt in ("O", "A+", "A", "B+", "B", "C+", "C", "D", "E"):
                    grade = clean_vt
                else:
                    for nm in re.findall(r"\b(\d{1,3})\b", vt):
                        iv = int(nm)
                        if 0 <= iv <= 200:
                            nums.append(iv)

            if len(subj_name) < 3 or (not nums and grade is None and not row_res):
                continue

            total_marks = nums[-1] if nums else None
            internal_marks = nums[0] if len(nums) >= 3 else None
            external_marks = nums[1] if len(nums) >= 3 else None
            if len(nums) == 2 and nums[0] <= nums[1]:
                internal_marks = nums[0]
                total_marks = nums[1]

            reconstructed.append({
                "subject_code": subj_code,
                "subject_name": subj_name,
                "credits": None,
                "internal_marks": internal_marks,
                "external_marks": external_marks,
                "total_marks": total_marks,
                "maximum_marks": 100 if (total_marks is not None and total_marks <= 100) else None,
                "grade": grade,
                "result": row_res or ("PASS" if total_marks is not None and total_marks >= 35 else None),
            })

        if reconstructed:
            fields["subjects"] = reconstructed
            confidences["subjects"] = round(
                min(0.88, sum(r.get("confidence", 0.72) for r in (kie.get("line_item_rows") or [])) / max(1, len(kie.get("line_item_rows") or []))),
                4,
            )
            provenance["subjects"] = f"Extracted via {backend} spatial line-item grouping"
            warnings[:] = [w for w in warnings if "No subject rows" not in w]

