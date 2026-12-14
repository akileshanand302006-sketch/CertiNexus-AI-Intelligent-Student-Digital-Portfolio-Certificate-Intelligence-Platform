"""
CertiNexus AI — Indian ID Vision (YOLO11/YOLOv8 + OpenBharatOCR) & Dataset Integration Tests
"""

from __future__ import annotations

import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from ml.classifiers.document_classifier import MultiPageDocumentClassifier
from ml.datasets.manager.storage_manager import DatasetStorageManager
from ml.extraction.indian_doc_extractor import IndianDocumentExtractor
from ml.extraction.indian_id_vision import (
    _ensure_openbharatocr,
    get_indian_id_vision_pipeline,
)
from ml.extraction.spatial_kie import load_jsonl
from ml.ocr.layout_engine import HybridLayoutEngine


class TestIndianIDDatasetsAndModels:
    def test_indian_datasets_normalized_under_budget(self):
        storage = DatasetStorageManager(root_dir=ROOT)
        audit = storage.audit_storage()
        assert audit["is_within_hard_limit"] is True
        assert audit["dataset_used_gb"] < 35.0

        kyc = load_jsonl(os.path.join(ROOT, "dataset", "managed", "normalized", "indian_kyc", "samples.jsonl"))
        pan = load_jsonl(os.path.join(ROOT, "dataset", "managed", "normalized", "pan_synthetic", "samples.jsonl"))
        aadhaar = load_jsonl(os.path.join(ROOT, "dataset", "managed", "normalized", "aadhaar_synthetic", "samples.jsonl"))
        dl = load_jsonl(os.path.join(ROOT, "dataset", "managed", "normalized", "dl_india", "samples.jsonl"))

        assert len(kyc) == 3000
        assert sum(1 for r in kyc if r.get("split") == "test") == 296
        assert len(pan) == 1000
        assert len(aadhaar) == 48
        assert len(dl) == 30

    def test_openbharatocr_shim_imports_cleanly_on_py314(self):
        ob = _ensure_openbharatocr()
        for fn in ("front_aadhaar", "back_aadhaar", "pan", "driving_licence", "passport", "voter_id_front", "vehicle_registration", "degree"):
            assert hasattr(ob, fn)

    def test_yolo_weights_classify_and_extract_with_pii_masking(self):
        kyc_test = [
            r for r in load_jsonl(os.path.join(ROOT, "dataset", "managed", "normalized", "indian_kyc", "samples.jsonl"))
            if r.get("split") == "test"
        ]
        aadhaar_sample = next(r for r in kyc_test if r.get("raw_document_type") == "aadhaar_card")
        pan_sample = next(r for r in kyc_test if r.get("raw_document_type") == "pan_card")

        vision = get_indian_id_vision_pipeline()
        a_img = os.path.join(ROOT, aadhaar_sample["image_path"])
        p_img = os.path.join(ROOT, pan_sample["image_path"])

        a_cls = vision.classify_image(a_img)
        p_cls = vision.classify_image(p_img)
        assert a_cls is not None and a_cls["predicted_class"] == "aadhaar"
        assert p_cls is not None and p_cls["predicted_class"] == "pan"

        engine = HybridLayoutEngine()
        extractor = IndianDocumentExtractor()

        a_layout = engine.process_file(a_img, "image/jpeg")
        a_res = extractor.extract(a_layout.reading_order_text or "", "aadhaar", "aadhaar.jpg", document_layout=a_layout)
        if a_res["fields"].get("aadhaar_number"):
            assert a_res["fields"]["aadhaar_number"].startswith("XXXX-XXXX-")

        p_layout = engine.process_file(p_img, "image/jpeg")
        p_res = extractor.extract(p_layout.reading_order_text or "", "pan", "pan.jpg", document_layout=p_layout)
        if p_res["fields"].get("pan_number"):
            assert re.fullmatch(r"[A-Z]{5}\*{4}[A-Z]", p_res["fields"]["pan_number"])

    def test_multipage_classifier_loads_trained_models(self):
        clf = MultiPageDocumentClassifier()
        res = clf.classify_document(
            text="INCOME TAX DEPARTMENT GOVT. OF INDIA PERMANENT ACCOUNT NUMBER ABCDE1234F Name: RAJESH KUMAR DOB: 12/04/1990",
            filename="pan_card.jpg",
        )
        assert res.predicted_class == "pan"
        assert res.confidence >= 0.75
