# CertiNexus AI — Dataset Storage Allocation & Quality Report

- **Generated At**: 2026-12-14T18:52:46Z
- **Target Dataset Limit**: 35.0 GB | **Hard Maximum**: 40.0 GB | **Safety Margin**: 2.5 GB
- **Actual Dataset Storage Used**: **3.5086 GB** (3592.79 MB) — `8.77%` of 40 GB ceiling
- **Remaining Safe Headroom**: **33.9914 GB** (Hard remaining: 36.4914 GB)
- **Storage Status**: **WITHIN_TARGET**
- **Disk Free Space**: 143.54 GB | **Temp Free**: 143.54 GB

## Separate Storage Accounting (Not Counted Against Dataset Budget)
- **Models, Checkpoints, Evaluation & Hub Model Cache**: 3.5664 GB
- **Protected User Uploads**: 0.0045 GB
- **Total Estimated Project Footprint**: 7.0794 GB

## Dataset Categories Used
| Category | Used (MB) | Used (GB) |
| :--- | ---: | ---: |
| `downloaded_source_and_archives` | 9.65 MB | 0.0094 GB |
| `extracted_and_processed_images` | 587.38 MB | 0.5736 GB |
| `normalized_datasets_and_annotations` | 2219.33 MB | 2.1673 GB |
| `synthetic_docs_and_gt` | 599.28 MB | 0.5852 GB |
| `dataset_caches` | 177.15 MB | 0.173 GB |
| `temporary_preprocessing_files` | 0.0 MB | 0.0 GB |

## Managed Public & Normalized Datasets
| Dataset | Source | License | Samples | Processed (MB) | Status | Validation |
| :--- | :--- | :--- | ---: | ---: | :--- | :--- |
| DocLayNet | `docling-project/DocLayNet-v1.2` | CDLA-Permissive-1.0 / Other (see card) | 78 | 31.92 | Partially downloaded (Replaced alternative) | PASS |
| PubLayNet | `creative-graphic-design/PubLayNet` | cdla-permissive-1.0 | 80 | 18.45 | Downloaded and validated | PASS |
| PubTables-1M | `docling-project/PubTables-1M_OTSL-v1.1` | cdla-permissive-2.0 / other | 80 | 9.46 | Downloaded and validated (Replaced alternative) | PASS |
| PubTabNet | `apoidea/pubtabnet-html` | cdla-permissive-1.0 | 73 | 2.85 | Partially downloaded | PASS |
| FUNSD | `nielsr/funsd-layoutlmv3` | Open / Academic Research (FUNSD) | 199 | 39.58 | Downloaded and validated | PASS |
| XFUND | `nnul/xfund-multilingual-normalized-layoutlmv3` | mit | 107 | 220.24 | Partially downloaded | PASS |
| CORD | `naver-clova-ix/cord-v2` | cc-by-4.0 | 1000 | 1488.73 | Downloaded and validated | PASS |
| SROIE (ICDAR 2019) | `jsdnrs/ICDAR2019-SROIE` | cc-by-4.0 | 96 | 71.45 | Partially downloaded | PASS |
| RVL-CDIP | `hadasBublil/rvl_cdip-small-200` | See original RVL-CDIP terms | 390 | 43.38 | Partially downloaded (Replaced alternative) | PASS |
| Resume NER Dataset | `yashpwr/resume-ner-training-data` | mit | 300 | 3.47 | Downloaded and validated | PASS |
| IIIT-INDIC-HW | `https://cvit.iiit.ac.in/research/projects/cvit-projects/iiit-indic-hw-words` | Academic Research (check website) | 0 | 0.0 | Failed verification | Not run |
| Indian KYC Document Extraction VLM | `Jwalit/kyc-document-extraction-vlm` | Apache-2.0 / Open Research | 3000 | 126.31 | Downloaded and validated | Not run |
| Pan Synthetic | `whoismatz/pan-card-ocr-synthetic` | Open / Community HF Dataset | 1000 | 36.12 | Downloaded and validated | Not run |
| Aadhaar Synthetic | `vk9199/aixbitss-aadhaar-synthetic` | Open / Community HF Dataset | 48 | 3.6 | Downloaded and validated | Not run |
| Dl India | `NIDHISH1980/indian-driving-license-dataset` | Open / Community HF Dataset | 30 | 5.01 | Downloaded and validated | Not run |
