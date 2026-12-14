"""
CertiNexus AI — Approved Priority Dataset Registry & Storage Allocation Plan

Holds verified source specs, alternative replacements, licensing metadata,
streaming preferences, and strict per-dataset planning budgets summing to 32.7 GB
(within 35 GB target / 40 GB hard ceiling).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


GB = 1024 ** 3


@dataclass
class DatasetCandidateSpec:
    key: str
    display_name: str
    task: str
    category_group: str  # layout, table, form_kv, structured_kie, classification, resume_ner, indic_hw, synthetic
    primary_repo_or_url: str
    verified_repo_or_url: str
    config: Optional[str]
    planned_budget_gb: float
    default_split: str
    eval_split: Optional[str]
    max_train_samples: int
    max_eval_samples: int
    streaming: bool
    is_huggingface: bool = True
    official_publisher: str = ""
    license_hint: str = "See repository card"
    replacement_reason: Optional[str] = None
    notes: str = ""

    @property
    def planned_budget_bytes(self) -> int:
        return int(self.planned_budget_gb * GB)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "key": self.key,
            "display_name": self.display_name,
            "task": self.task,
            "category_group": self.category_group,
            "primary_repo_or_url": self.primary_repo_or_url,
            "verified_repo_or_url": self.verified_repo_or_url,
            "config": self.config,
            "planned_budget_gb": self.planned_budget_gb,
            "default_split": self.default_split,
            "eval_split": self.eval_split,
            "max_train_samples": self.max_train_samples,
            "max_eval_samples": self.max_eval_samples,
            "streaming": self.streaming,
            "is_huggingface": self.is_huggingface,
            "official_publisher": self.official_publisher,
            "license_hint": self.license_hint,
            "replacement_reason": self.replacement_reason,
            "notes": self.notes,
        }


APPROVED_DATASETS: Dict[str, DatasetCandidateSpec] = {
    "doclaynet": DatasetCandidateSpec(
        key="doclaynet",
        display_name="DocLayNet",
        task="document_layout_detection",
        category_group="layout",
        primary_repo_or_url="docling-project/DocLayNet",
        verified_repo_or_url="docling-project/DocLayNet-v1.2",
        config="default",
        planned_budget_gb=2.5,
        default_split="train",
        eval_split="validation",
        max_train_samples=60,
        max_eval_samples=20,
        streaming=True,
        official_publisher="IBM / Docling Project",
        license_hint="CDLA-Permissive-1.0 / Other (see card)",
        replacement_reason="docling-project/DocLayNet uses a deprecated DocLayNet.py loading script unsupported by datasets>=3.x; switched to official Parquet release docling-project/DocLayNet-v1.2 (39.77 GB full).",
        notes="Streamed bounded subset to stay strictly within 2.5 GB budget.",
    ),
    "publaynet": DatasetCandidateSpec(
        key="publaynet",
        display_name="PubLayNet",
        task="document_layout_detection",
        category_group="layout",
        primary_repo_or_url="IBM PubLayNet",
        verified_repo_or_url="creative-graphic-design/PubLayNet",
        config="default",
        planned_budget_gb=4.0,
        default_split="train",
        eval_split="validation",
        max_train_samples=60,
        max_eval_samples=20,
        streaming=True,
        official_publisher="IBM Research",
        license_hint="cdla-permissive-1.0",
        notes="Full Parquet mirror is 107.60 GB; streamed bounded subset to remain within 4.0 GB budget.",
    ),
    "pubtables_1m": DatasetCandidateSpec(
        key="pubtables_1m",
        display_name="PubTables-1M",
        task="table_structure_recognition",
        category_group="table",
        primary_repo_or_url="bsmock/pubtables-1m",
        verified_repo_or_url="docling-project/PubTables-1M_OTSL-v1.1",
        config="default",
        planned_budget_gb=8.0,
        default_split="train",
        eval_split="val",
        max_train_samples=60,
        max_eval_samples=20,
        streaming=True,
        official_publisher="Microsoft Research / Docling OTSL",
        license_hint="cdla-permissive-2.0 / other",
        replacement_reason="bsmock/pubtables-1m hosts 117 GB raw archives without structured HF splits; docling-project/PubTables-1M_OTSL-v1.1 provides Parquet OTSL/HTML cells+bboxes (24.23 GB full).",
        notes="Streamed bounded subset within 8.0 GB planned allocation.",
    ),
    "pubtabnet": DatasetCandidateSpec(
        key="pubtabnet",
        display_name="PubTabNet",
        task="table_image_to_structure",
        category_group="table",
        primary_repo_or_url="IBM PubTabNet",
        verified_repo_or_url="apoidea/pubtabnet-html",
        config="default",
        planned_budget_gb=5.0,
        default_split="train",
        eval_split="validation",
        max_train_samples=60,
        max_eval_samples=20,
        streaming=True,
        official_publisher="IBM Research",
        license_hint="cdla-permissive-1.0",
        notes="Full repo is 12.75 GB; streamed bounded subset within 5.0 GB budget.",
    ),
    "funsd": DatasetCandidateSpec(
        key="funsd",
        display_name="FUNSD",
        task="form_key_value_ner",
        category_group="form_kv",
        primary_repo_or_url="nielsr/funsd-layoutlmv3",
        verified_repo_or_url="nielsr/funsd-layoutlmv3",
        config="funsd",
        planned_budget_gb=0.2,
        default_split="train",
        eval_split="test",
        max_train_samples=149,
        max_eval_samples=50,
        streaming=False,
        official_publisher="Guillaume Jaume et al. / Niels Rogge",
        license_hint="Open / Academic Research (FUNSD)",
        notes="Full dataset is ~36 MB; fits completely inside 0.2 GB budget.",
    ),
    "xfund": DatasetCandidateSpec(
        key="xfund",
        display_name="XFUND",
        task="multilingual_form_understanding",
        category_group="form_kv",
        primary_repo_or_url="Microsoft XFUND",
        verified_repo_or_url="nnul/xfund-multilingual-normalized-layoutlmv3",
        config="default",
        planned_budget_gb=0.5,
        default_split="train",
        eval_split="val",
        max_train_samples=80,
        max_eval_samples=30,
        streaming=True,
        official_publisher="Microsoft Research (Normalized mirror)",
        license_hint="mit",
        notes="Verified MIT Parquet release (0.761 GB full); FrancophonIA/XFUND requires per-language config.",
    ),
    "cord": DatasetCandidateSpec(
        key="cord",
        display_name="CORD",
        task="structured_receipt_kie",
        category_group="structured_kie",
        primary_repo_or_url="naver-clova-ix/cord-v2",
        verified_repo_or_url="naver-clova-ix/cord-v2",
        config="default",
        planned_budget_gb=1.6,
        default_split="train",
        eval_split="test",
        max_train_samples=800,
        max_eval_samples=100,
        streaming=False,
        official_publisher="NAVER Clova AI",
        license_hint="cc-by-4.0",
        notes="Full CORD-v2 dataset (800 train, 100 validation, 100 test; ~1.45 GB normalized) within 35 GB global budget.",
    ),
    "sroie": DatasetCandidateSpec(
        key="sroie",
        display_name="SROIE (ICDAR 2019)",
        task="receipt_ocr_and_kie",
        category_group="structured_kie",
        primary_repo_or_url="ICDAR 2019 SROIE",
        verified_repo_or_url="jsdnrs/ICDAR2019-SROIE",
        config="default",
        planned_budget_gb=0.3,
        default_split="train",
        eval_split="test",
        max_train_samples=80,
        max_eval_samples=40,
        streaming=True,
        official_publisher="ICDAR 2019 SROIE Benchmark",
        license_hint="cc-by-4.0",
        notes="Verified Parquet mirror (0.51 GB full); streamed bounded subset within 0.3 GB budget.",
    ),
    "rvl_cdip": DatasetCandidateSpec(
        key="rvl_cdip",
        display_name="RVL-CDIP",
        task="visual_document_classification",
        category_group="classification",
        primary_repo_or_url="aharley/rvl_cdip",
        verified_repo_or_url="hadasBublil/rvl_cdip-small-200",
        config="default",
        planned_budget_gb=3.9,
        default_split="train",
        eval_split="validation",
        max_train_samples=320,
        max_eval_samples=80,
        streaming=True,
        official_publisher="Ryerson Vision Lab (Parquet subset mirror)",
        license_hint="See original RVL-CDIP terms",
        replacement_reason="aharley/rvl_cdip uses unsupported rvl_cdip.py script (38.78 GB); chainyo/rvl-cdip is 45.66 GB (above 40 GB hard limit if materialized). hadasBublil/rvl_cdip-small-200 provides a 0.387 GB Parquet subset cleanly.",
        notes="Used strictly for visual document representation baselines, NOT final 24-class taxonomy labels.",
    ),
    "resume_ner": DatasetCandidateSpec(
        key="resume_ner",
        display_name="Resume NER Dataset",
        task="resume_entity_extraction",
        category_group="resume_ner",
        primary_repo_or_url="yashpwr/resume-ner-training-data",
        verified_repo_or_url="yashpwr/resume-ner-training-data",
        config="default",
        planned_budget_gb=0.2,
        default_split="train",
        eval_split=None,
        max_train_samples=300,
        max_eval_samples=0,
        streaming=True,
        official_publisher="Community (yashpwr)",
        license_hint="mit",
        notes="Verified MIT JSONL/chat format with entity annotations (0.062 GB full); document-level split applied locally.",
    ),
    "iiit_indic_hw": DatasetCandidateSpec(
        key="iiit_indic_hw",
        display_name="IIIT-INDIC-HW",
        task="indic_handwriting_recognition",
        category_group="indic_hw",
        primary_repo_or_url="https://cvit.iiit.ac.in/research/projects/cvit-projects/iiit-indic-hw-words",
        verified_repo_or_url="https://cvit.iiit.ac.in/research/projects/cvit-projects/iiit-indic-hw-words",
        config=None,
        planned_budget_gb=1.5,
        default_split="train",
        eval_split=None,
        max_train_samples=0,
        max_eval_samples=0,
        streaming=False,
        is_huggingface=False,
        official_publisher="CVIT IIIT Hyderabad",
        license_hint="Academic Research (check website)",
        notes="Official URL inaccessible in current offline/DNS environment; deferred since current CertiNexus pipeline focuses on printed English documents.",
    ),
    "synthetic_indian": DatasetCandidateSpec(
        key="synthetic_indian",
        display_name="Synthetic Indian Document Corpus",
        task="indian_academic_and_career_extraction",
        category_group="synthetic",
        primary_repo_or_url="local://ml.datasets.synthetic",
        verified_repo_or_url="local://ml.datasets.synthetic",
        config="template_disjoint_v2",
        planned_budget_gb=5.0,
        default_split="train",
        eval_split="test",
        max_train_samples=220,
        max_eval_samples=110,
        streaming=False,
        is_huggingface=False,
        official_publisher="CertiNexus AI Synthetic Engine",
        license_hint="CC-BY-SA-4.0 (Synthetic Fictional Entities Only)",
        notes="Fictional names/IDs only; covers marksheets, transcripts, arrear sheets, certificates, resumes, timetables, fee receipts, and admin forms.",
    ),
}


def get_planned_allocation_summary() -> Dict[str, Any]:
    items = [spec.to_dict() for spec in APPROVED_DATASETS.values()]
    total_planned_gb = round(sum(spec.planned_budget_gb for spec in APPROVED_DATASETS.values()), 2)
    return {
        "target_storage_gb": 35.0,
        "hard_max_storage_gb": 40.0,
        "safety_margin_gb": 2.5,
        "total_planned_allocation_gb": total_planned_gb,
        "unallocated_overhead_margin_gb": round(40.0 - total_planned_gb, 2),
        "datasets": items,
    }
