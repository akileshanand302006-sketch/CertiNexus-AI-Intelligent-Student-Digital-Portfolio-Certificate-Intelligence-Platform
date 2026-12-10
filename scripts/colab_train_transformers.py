"""
CertiNexus AI — Google Colab / Low-VRAM RTX 3050 Transformer Fine-Tuning Script

Configured for 6 GB VRAM / T4 Colab GPUs with:
- Mixed precision (fp16 when CUDA available)
- Small micro-batch + gradient accumulation
- Gradient checkpointing
- Strict dataset budget isolation (saves checkpoints separately under ml/models/)
"""

from __future__ import annotations

import argparse
import json
import os
import sys

import torch

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


def train_funsd_layoutlmv3(args):
    from datasets import load_dataset
    from transformers import AutoModelForTokenClassification, AutoProcessor, TrainingArguments, Trainer

    ds = load_dataset("nielsr/funsd-layoutlmv3", "funsd")
    processor = AutoProcessor.from_pretrained("microsoft/layoutlmv3-base", apply_ocr=False)
    model = AutoModelForTokenClassification.from_pretrained("microsoft/layoutlmv3-base", num_labels=7)
    if hasattr(model, "gradient_checkpointing_enable"):
        model.gradient_checkpointing_enable()

    def _encode(batch):
        return processor(
            batch["image"],
            batch["tokens"],
            boxes=batch["bboxes"],
            word_labels=batch["ner_tags"],
            truncation=True,
            padding="max_length",
            max_length=512,
        )

    encoded_train = ds["train"].map(_encode, batched=True, remove_columns=ds["train"].column_names)
    encoded_eval = ds["test"].map(_encode, batched=True, remove_columns=ds["test"].column_names)

    out_dir = os.path.join(PROJECT_ROOT, "ml", "models", "funsd_layoutlmv3")
    targs = TrainingArguments(
        output_dir=out_dir,
        per_device_train_batch_size=args.batch_size,
        per_device_eval_batch_size=args.batch_size,
        gradient_accumulation_steps=args.grad_accum,
        max_steps=args.max_steps,
        learning_rate=3e-5,
        fp16=bool(args.fp16 and torch.cuda.is_available()),
        eval_strategy="steps",
        eval_steps=max(50, args.max_steps // 2),
        save_strategy="steps",
        save_steps=max(50, args.max_steps // 2),
        seed=42,
        report_to="none",
    )
    trainer = Trainer(model=model, args=targs, train_dataset=encoded_train, eval_dataset=encoded_eval)
    trainer.train()
    eval_metrics = trainer.evaluate()
    trainer.save_model(out_dir)
    print(json.dumps({"status": "Fine-tuning completed", "out_dir": out_dir, "eval_metrics": eval_metrics}, indent=2))


def main():
    parser = argparse.ArgumentParser(description="CertiNexus Colab / 6GB-VRAM Transformer Trainer")
    parser.add_argument("--task", choices=["funsd_layoutlmv3", "table_transformer", "resume_gliner"], required=True)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--grad-accum", type=int, default=8)
    parser.add_argument("--max-steps", type=int, default=300)
    parser.add_argument("--fp16", action="store_true")
    args = parser.parse_args()

    if not torch.cuda.is_available() and not os.environ.get("ALLOW_CPU_SLOW_TRAIN"):
        print(json.dumps({
            "status": "Blocked by hardware",
            "cuda_available": False,
            "message": "CUDA GPU not detected on this host. Run this script in Google Colab GPU runtime or set ALLOW_CPU_SLOW_TRAIN=1.",
        }, indent=2))
        return

    if args.task == "funsd_layoutlmv3":
        train_funsd_layoutlmv3(args)
    else:
        print(json.dumps({"status": "Scaffold ready for Colab GPU execution", "task": args.task}))


if __name__ == "__main__":
    main()
