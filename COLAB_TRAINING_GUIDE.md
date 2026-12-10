# CertiNexus AI — Google Colab GPU & RTX 3050 (6 GB VRAM) Training Guide

Local development machines running CPU-only PyTorch (or 6 GB VRAM laptops like RTX 3050)
cannot fine-tune full vision-language transformers at high resolution comfortably.
Use the companion script `scripts/colab_train_transformers.py` in Google Colab (T4 / L4 15–24 GB VRAM)
or run local low-VRAM mixed-precision settings (`fp16=True`, `per_device_train_batch_size=1`,
`gradient_accumulation_steps=8`, `gradient_checkpointing=True`).

## 1. Colab Setup

```bash
!git clone <your-repo-url>
%cd CertiNexus-AI-Intelligent-Student-Digital-Portfolio-Certificate-Intelligence-Platform
!pip install -r requirements.txt accelerate bitsandbytes peft
```

## 2. Dataset Synchronization (Within <= 40 GB Budget)

```bash
!python -m ml.datasets.manager verify
!python -m ml.datasets.manager download --limit 250 --eval-limit 60
!python -m ml.datasets.synthetic.corpus_builder
!python -m ml.datasets.manager validate
```

## 3. Fine-Tune Task-Specific Transformers on GPU

1. **LayoutLMv3 Form/KIE (`nielsr/funsd-layoutlmv3` + `XFUND`)**:
   `!python scripts/colab_train_transformers.py --task funsd_layoutlmv3 --fp16 --grad-accum 8 --max-steps 500`
2. **Table Transformer (`docling-project/PubTables-1M_OTSL-v1.1` / Synthetic Marksheets)**:
   `!python scripts/colab_train_transformers.py --task table_transformer --fp16 --grad-accum 8 --max-steps 400`
3. **GLiNER / Resume NER**:
   `!python scripts/colab_train_transformers.py --task resume_gliner --fp16 --batch-size 2`

## 4. Export Checkpoint Back to Local Repository

Download the saved folder from `/content/checkpoints/<task>` into `ml/models/<task>/` locally and register via `ml/datasets/training/model_registry.py`.
