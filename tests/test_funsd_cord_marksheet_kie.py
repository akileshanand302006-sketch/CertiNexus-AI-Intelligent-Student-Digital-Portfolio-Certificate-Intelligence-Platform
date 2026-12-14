"""
CertiNexus AI — FUNSD + CORD-v2 Spatial KIE & Marksheet Integration Tests

Verifies:
1. Unified FUNSD + CORD-v2 dataset normalization integrity & storage budget (<= 40 GB).
2. Spatial BIO tag mapping & 28-feature contextual extractor invariants.
3. Spatial KEY->VALUE linking & LINE_ITEM vs SUMMARY_VAL separation.
4. Indian Board / SSLC Marksheet classification (`academic_marksheet` -> `marksheet`)
   and borderless scanned marksheet extraction via `LayoutMarksheetExtractor`.
"""

from __future__ import annotations

import os
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from ml.classifiers.document_classifier import MultiPageDocumentClassifier
from ml.classifiers.document_router import DocumentTypeRouter
from ml.datasets.manager.storage_manager import DatasetStorageManager
from ml.extraction.spatial_kie import (
    KIE_LABELS,
    convert_sample_to_unified_bio,
    extract_contextual_token_features,
    link_spatial_key_values_and_rows,
    load_jsonl,
    map_cord_label_to_kie_base,
    map_funsd_label_to_kie,
)
from ml.extraction.table_marksheet_extractor import LayoutMarksheetExtractor
from ml.ocr.layout_engine import DocumentLayout, LayoutBlock, LayoutWord, PageLayout


class TestFUNSDAndCORDDatasetAndBudget:
    def test_funsd_and_cord_full_normalized_and_under_budget(self):
        storage = DatasetStorageManager(root_dir=ROOT)
        audit = storage.audit_storage()
        assert audit["is_within_hard_limit"] is True
        assert audit["dataset_used_gb"] < 35.0

        funsd_rows = load_jsonl(os.path.join(ROOT, "dataset", "managed", "normalized", "funsd", "samples.jsonl"))
        cord_rows = load_jsonl(os.path.join(ROOT, "dataset", "managed", "normalized", "cord", "samples.jsonl"))
        assert len(funsd_rows) == 199
        assert sum(1 for r in funsd_rows if r.get("split") == "train") == 149
        assert sum(1 for r in funsd_rows if r.get("split") == "test") == 50

        assert len(cord_rows) == 1000
        assert sum(1 for r in cord_rows if r.get("split") == "train") == 800
        assert sum(1 for r in cord_rows if r.get("split") == "validation") == 100
        assert sum(1 for r in cord_rows if r.get("split") == "test") == 100


class TestUnifiedBIOAndSpatialDecoder:
    def test_tag_mappings_cover_funsd_and_cord(self):
        assert map_funsd_label_to_kie("B-QUESTION") == "B-KEY"
        assert map_funsd_label_to_kie("I-ANSWER") == "I-VALUE"
        assert map_cord_label_to_kie_base("menu.cnt") == "LINE_CODE"
        assert map_cord_label_to_kie_base("menu.nm") == "LINE_NAME"
        assert map_cord_label_to_kie_base("menu.price") == "LINE_VAL"
        assert map_cord_label_to_kie_base("total.total_price") == "SUMMARY_VAL"
        assert len(KIE_LABELS) == 15

    def test_contextual_feature_matrix_shape(self):
        funsd_rows = load_jsonl(os.path.join(ROOT, "dataset", "managed", "normalized", "funsd", "samples.jsonl"))
        words, bboxes, tags = convert_sample_to_unified_bio(funsd_rows[0])
        assert len(words) == len(bboxes) == len(tags) > 0
        feats = extract_contextual_token_features(words, bboxes)
        assert feats.shape == (len(words), 28)

    def test_link_spatial_kv_and_separate_summary_totals(self):
        words = [
            "Register", "No:", "21CS045",
            "Mathematics", "94", "PASS",
            "Physics", "88", "PASS",
            "Grand", "Total", "182",
        ]
        bboxes = [
            [0.08, 0.12, 0.18, 0.15], [0.19, 0.12, 0.24, 0.15], [0.30, 0.12, 0.44, 0.15],
            [0.10, 0.30, 0.32, 0.33], [0.60, 0.30, 0.66, 0.33], [0.75, 0.30, 0.85, 0.33],
            [0.10, 0.36, 0.25, 0.39], [0.60, 0.36, 0.66, 0.39], [0.75, 0.36, 0.85, 0.39],
            [0.10, 0.50, 0.20, 0.53], [0.21, 0.50, 0.30, 0.53], [0.60, 0.50, 0.68, 0.53],
        ]
        labels = [
            "B-KEY", "I-KEY", "B-VALUE",
            "B-LINE_NAME", "B-LINE_VAL", "B-LINE_VAL",
            "B-LINE_NAME", "B-LINE_VAL", "B-LINE_VAL",
            "B-KEY", "I-KEY", "B-SUMMARY_VAL",
        ]
        decoded = link_spatial_key_values_and_rows(words, bboxes, labels)
        kv_map = {kv["key"].lower(): kv["value"] for kv in decoded["key_value_pairs"]}
        assert kv_map["register no"] == "21CS045"
        assert kv_map["grand total"] == "182"
        assert len(decoded["line_item_rows"]) == 2
        assert decoded["line_item_rows"][0]["name"] == "Mathematics"
        assert decoded["line_item_rows"][0]["values"] == ["94", "PASS"]
        assert "182" in decoded["summary_items"]


class TestSSLCBoardAndLayoutMarksheetIntegration:
    def test_sslc_board_marksheet_classified_as_marksheet(self):
        cls24 = MultiPageDocumentClassifier()
        router = DocumentTypeRouter()
        ocr_text = (
            "BOARD OF SECONDARY EDUCATION TAMIL NADU\n"
            "SECONDARY SCHOOL LEAVING CERTIFICATE (SSLC)\n"
            "Name of Candidate: AKILESH ANAND\n"
            "Register Number: 4128956\n"
            "TAMIL 092 | ENGLISH 091 | MATHEMATICS 098 | SCIENCE 095 | SOCIAL SCIENCE 094\n"
            "Grand Total: 470 Out of 500 Result: PASS"
        )
        res24 = cls24.classify_page(ocr_text, filename="SSLC Marksheet.jpeg")
        assert res24.predicted_class == "academic_marksheet"
        assert res24.confidence >= 0.65

        routed = router.route(ocr_text, filename="SSLC Marksheet.jpeg")
        assert routed["document_type"] == "marksheet"

    def test_borderless_scanned_marksheet_layout_extraction(self):
        # Construct borderless layout blocks (tables=[]) mimicking scanned OCR on JPEG marksheet
        rows_data = [
            ("SECONDARY SCHOOL LEAVING CERTIFICATE", 0.08, ["SECONDARY", "SCHOOL", "LEAVING", "CERTIFICATE"], [[0.15, 0.06, 0.30, 0.09], [0.31, 0.06, 0.42, 0.09], [0.43, 0.06, 0.56, 0.09], [0.57, 0.06, 0.78, 0.09]]),
            ("Register Number: 4128956", 0.16, ["Register", "Number:", "4128956"], [[0.10, 0.15, 0.22, 0.18], [0.23, 0.15, 0.35, 0.18], [0.42, 0.15, 0.56, 0.18]]),
            ("Candidate Name: AKILESH ANAND", 0.21, ["Candidate", "Name:", "AKILESH", "ANAND"], [[0.10, 0.20, 0.23, 0.23], [0.24, 0.20, 0.33, 0.23], [0.42, 0.20, 0.55, 0.23], [0.56, 0.20, 0.68, 0.23]]),
            ("MATHEMATICS 098 PASS", 0.42, ["MATHEMATICS", "098", "PASS"], [[0.10, 0.40, 0.34, 0.43], [0.62, 0.40, 0.70, 0.43], [0.78, 0.40, 0.88, 0.43]]),
            ("SCIENCE 095 PASS", 0.48, ["SCIENCE", "095", "PASS"], [[0.10, 0.46, 0.28, 0.49], [0.62, 0.46, 0.70, 0.49], [0.78, 0.46, 0.88, 0.49]]),
        ]
        blocks = []
        for idx, (txt, yc, w_txts, w_bbs) in enumerate(rows_data):
            lw = [LayoutWord(text=wt, bbox=[b[0] * 1000, b[1] * 1400, b[2] * 1000, b[3] * 1400], norm_bbox=b) for wt, b in zip(w_txts, w_bbs)]
            blocks.append(
                LayoutBlock(
                    block_id=f"b_{idx}",
                    page_number=1,
                    bbox=[100.0, yc * 1400, 900.0, (yc + 0.03) * 1400],
                    norm_bbox=[0.10, yc - 0.015, 0.90, yc + 0.015],
                    text=txt,
                    block_type="paragraph",
                    reading_order=idx,
                    words=lw,
                )
            )

        layout = DocumentLayout(
            file_path="SSLC_Marksheet.pdf",
            file_type="image",
            page_count=1,
            pages=[PageLayout(page_number=1, width=1000, height=1400, is_native_pdf=False, engine_used="ocr", blocks=blocks, tables=[])],
            full_text="\n".join(r[0] for r in rows_data),
            reading_order_text="\n".join(r[0] for r in rows_data),
            all_blocks=blocks,
            all_tables=[],
        )

        extractor = LayoutMarksheetExtractor()
        res = extractor.extract(layout.reading_order_text, document_layout=layout, filename="SSLC Marksheet.jpeg")
        fields = res["fields"]
        assert fields["register_number"] == "4128956"
        assert "Akilesh" in (fields["student_name"] or "")
