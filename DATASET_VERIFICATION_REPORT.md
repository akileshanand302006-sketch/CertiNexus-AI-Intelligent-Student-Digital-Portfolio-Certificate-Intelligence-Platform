# CertiNexus AI — Dataset Verification & License Report

- **Generated At**: 2026-12-10T09:52:36Z
- **Candidates Evaluated**: 12
- **Planned Dataset Budget Total**: 32.7 GB (Hard Limit: 40.0 GB)

| Dataset | Candidate / Verified Source | License | Full Size (GB) | Planned (GB) | Status |
| :--- | :--- | :--- | ---: | ---: | :--- |
| DocLayNet | `docling-project/DocLayNet-v1.2 (alt for `docling-project/DocLayNet`)` | CDLA-Permissive-1.0 / Other (see card) | 37.039 | 2.5 | **Replaced by an alternative** |
|  | *Replacement Note*: docling-project/DocLayNet uses a deprecated DocLayNet.py loading script unsupported by datasets>=3.x; switched to official Parquet release docling-project/DocLayNet-v1.2 (39.77 GB full). | | | | |
| PubLayNet | `creative-graphic-design/PubLayNet (alt for `IBM PubLayNet`)` | cdla-permissive-1.0 | 100.208 | 4.0 | **Verified and ready** |
| PubTables-1M | `docling-project/PubTables-1M_OTSL-v1.1 (alt for `bsmock/pubtables-1m`)` | other | 22.562 | 8.0 | **Replaced by an alternative** |
|  | *Replacement Note*: bsmock/pubtables-1m hosts 117 GB raw archives without structured HF splits; docling-project/PubTables-1M_OTSL-v1.1 provides Parquet OTSL/HTML cells+bboxes (24.23 GB full). | | | | |
| PubTabNet | `apoidea/pubtabnet-html (alt for `IBM PubTabNet`)` | cdla-permissive-1.0 | 11.878 | 5.0 | **Verified and ready** |
| FUNSD | `nielsr/funsd-layoutlmv3` | Open / Academic Research (FUNSD) | 0.033 | 0.2 | **Verified and ready** |
| XFUND | `nnul/xfund-multilingual-normalized-layoutlmv3 (alt for `Microsoft XFUND`)` | mit | 0.709 | 0.5 | **Verified and ready** |
| CORD | `naver-clova-ix/cord-v2` | cc-by-4.0 | 2.149 | 0.5 | **Verified and ready** |
| SROIE (ICDAR 2019) | `jsdnrs/ICDAR2019-SROIE (alt for `ICDAR 2019 SROIE`)` | cc-by-4.0 | 0.475 | 0.3 | **Verified and ready** |
| RVL-CDIP | `hadasBublil/rvl_cdip-small-200 (alt for `aharley/rvl_cdip`)` | See original RVL-CDIP terms | 0.361 | 5.0 | **Replaced by an alternative** |
|  | *Replacement Note*: aharley/rvl_cdip uses unsupported rvl_cdip.py script (38.78 GB); chainyo/rvl-cdip is 45.66 GB (above 40 GB hard limit if materialized). hadasBublil/rvl_cdip-small-200 provides a 0.387 GB Parquet subset cleanly. | | | | |
| Resume NER Dataset | `yashpwr/resume-ner-training-data` | mit | 0.058 | 0.2 | **Verified and ready** |
| IIIT-INDIC-HW | `https://cvit.iiit.ac.in/research/projects/cvit-projects/iiit-indic-hw-words` | Academic Research (check website) | N/A | 1.5 | **Unavailable** |
| Synthetic Indian Document Corpus | `local://ml.datasets.synthetic` | CC-BY-SA-4.0 (Synthetic Fictional Entities Only) | 0.000 | 5.0 | **Verified and ready** |
