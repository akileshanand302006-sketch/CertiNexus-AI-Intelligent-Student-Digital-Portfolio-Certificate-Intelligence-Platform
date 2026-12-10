# CertiNexus AI — Dataset Acquisition & Verification Report

**Execution Timestamp:** 2026-10-16T06:49:47Z  
**Manifest:** `configs/datasets.yaml` (v1.0.0)  

## 1. Candidate Hugging Face Public Datasets Evaluation

| Dataset Key | Identifier | Status | License | Verified Features / Reason |
|-------------|------------|--------|---------|-----------------------------|
| **funsd** | `nielsr/funsd` | `VERIFIED_ACCESSIBLE` | Open / Academic Research | id, words, bboxes, ner_tags, image |
| **xfund** | `nielsr/xfund` | `RESTRICTED_OR_UNAVAILABLE` | CC-BY-4.0 | Dataset 'nielsr/xfund' doesn't exist on the H |
| **cord** | `naver-clova-ix/cord-v2` | `VERIFIED_ACCESSIBLE` | CC-BY-4.0 | image, ground_truth |
| **sroie** | `darentang/sroie` | `RESTRICTED_OR_UNAVAILABLE` | Research / Non-Commercial | Dataset scripts are no longer supported, but  |
| **doclaynet** | `pierreguillou/DocLayNet-base` | `RESTRICTED_OR_UNAVAILABLE` | CDLA-Permissive-1.0 | Dataset scripts are no longer supported, but  |
| **rvl_cdip** | `rvl_cdip` | `SKIPPED` | Academic Use | Dataset is 38GB with non-streamable archive;  |
| **kleister_nda** | `applicaai/kleister-nda` | `RESTRICTED_OR_UNAVAILABLE` | CC-BY-SA-4.0 | Dataset 'applicaai/kleister-nda' doesn't exis |

## 2. Local & Synthetic Ground-Truth Collections

| Dataset Key | File Path | Actual Samples | Task | Benchmark / Accuracy | Status |
|-------------|-----------|----------------|------|----------------------|--------|
| **synthetic_marksheets** | `dataset/raw/synthetic_marksheets.json` | 1000 | marksheet_table_extraction | 100.0% | `VERIFIED_READY` |
| **synthetic_resumes** | `dataset/raw/synthetic_resumes.json` | 1000 | resume_entity_and_skill_extraction | 100.0% | `VERIFIED_READY` |
| **certificate_corpus** | `dataset/processed/cleaned_dataset.csv` | 2750 | certificate_classification | 100.0% | `VERIFIED_READY` |

## 3. Dataset Acquisition Policy & Compliance

- **Zero-Hallucination Policy:** If a dataset cannot be accessed programmatically without credentials or exceeds storage limits, it is marked with its exact reason rather than falsely claiming full ingestion.
- **Synthetic Ground-Truth Verification:** Synthetic Indian marksheets and resumes are paired with 100% verified ground-truth fields to benchmark extraction without violating real-world privacy.
- **Hugging Face Streaming:** Public datasets are streamed safely in bounded slices, preventing gigabyte disk bloat while verifying schema compatibility.
