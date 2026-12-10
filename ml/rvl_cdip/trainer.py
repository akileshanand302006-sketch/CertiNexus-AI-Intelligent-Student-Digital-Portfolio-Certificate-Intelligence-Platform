"""
CertiNexus AI — PyTorch GPU/CPU Trainer for 16-Class RVL-CDIP Classification

Supports:
- Architectures: `resnet50`, `efficientnet_b0`, `convnext_tiny`, `vit_b_16`
- RTX 3050 6 GB VRAM optimization: mixed precision (`torch.amp`), small batch sizes,
  gradient accumulation, differential backbone vs classifier head LR, gradient clipping,
  cosine LR decay / ReduceLROnPlateau, early stopping, class weighting, label smoothing,
  and deterministic seed reproducibility.
- Checkpoint disk limit guard under `ml/models/rvl_cdip/` (separate from dataset budget).
"""

from __future__ import annotations

import copy
import os
import random
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import balanced_accuracy_score, f1_score, top_k_accuracy_score
from torch.utils.data import DataLoader
from torchvision import models

from ml.datasets.manager.manifest import load_json_safe, save_json_atomic
from ml.datasets.manager.storage_manager import DatasetStorageManager, GB, MB
from ml.rvl_cdip.preprocessing import (
    RVLCDIPDataset,
    build_transforms,
    save_preprocessing_config,
)


def set_reproducible_seed(seed: int = 42) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def build_rvl_model(arch: str, num_classes: int = 16, pretrained: bool = True, dropout: float = 0.25) -> Tuple[nn.Module, List[nn.Parameter], List[nn.Parameter]]:
    """
    Build a pretrained torchvision vision model with a 16-class head and return
    `(model, backbone_params, head_params)` for differential fine-tuning.
    """
    arch_l = arch.lower().strip()
    if arch_l == "resnet50":
        w = models.ResNet50_Weights.DEFAULT if pretrained else None
        m = models.resnet50(weights=w)
        in_f = m.fc.in_features
        m.fc = nn.Sequential(nn.Dropout(dropout), nn.Linear(in_f, num_classes))
        head_params = list(m.fc.parameters())
        backbone_params = [p for n, p in m.named_parameters() if not n.startswith("fc.")]
        return m, backbone_params, head_params

    if arch_l == "efficientnet_b0":
        w = models.EfficientNet_B0_Weights.DEFAULT if pretrained else None
        m = models.efficientnet_b0(weights=w)
        in_f = m.classifier[1].in_features
        m.classifier = nn.Sequential(nn.Dropout(dropout), nn.Linear(in_f, num_classes))
        head_params = list(m.classifier.parameters())
        backbone_params = [p for n, p in m.named_parameters() if not n.startswith("classifier.")]
        return m, backbone_params, head_params

    if arch_l == "convnext_tiny":
        w = models.ConvNeXt_Tiny_Weights.DEFAULT if pretrained else None
        m = models.convnext_tiny(weights=w)
        in_f = m.classifier[2].in_features
        m.classifier[2] = nn.Sequential(nn.Dropout(dropout), nn.Linear(in_f, num_classes))
        head_params = list(m.classifier.parameters())
        backbone_params = [p for n, p in m.named_parameters() if not n.startswith("classifier.")]
        return m, backbone_params, head_params

    if arch_l == "vit_b_16":
        w = models.ViT_B_16_Weights.DEFAULT if pretrained else None
        m = models.vit_b_16(weights=w)
        in_f = m.heads.head.in_features
        m.heads.head = nn.Linear(in_f, num_classes)
        head_params = list(m.heads.parameters())
        backbone_params = [p for n, p in m.named_parameters() if not n.startswith("heads.")]
        return m, backbone_params, head_params

    raise ValueError(f"Unsupported architecture: {arch}")


def _set_requires_grad(params: List[nn.Parameter], flag: bool) -> None:
    for p in params:
        p.requires_grad = flag


def train_rvl_experiment(
    root_dir: str,
    experiment_id: str,
    arch: str = "resnet50",
    image_size: int = 224,
    batch_size: int = 16,
    grad_accum_steps: int = 2,
    epochs: int = 6,
    lr: float = 3e-4,
    backbone_lr_mult: float = 0.25,
    weight_decay: float = 1e-4,
    scheduler_type: str = "cosine",
    label_smoothing: float = 0.08,
    unfreeze_epoch: int = 1,
    aug_strength: str = "mild",
    use_class_weights: bool = False,
    early_stopping_patience: int = 3,
    seed: int = 42,
    init_checkpoint: Optional[str] = None,
    max_checkpoint_budget_gb: float = 3.0,
    num_workers: int = 2,
) -> Dict[str, Any]:
    """Execute one controlled PyTorch experiment and save best validation checkpoint + metrics."""
    set_reproducible_seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = (device.type == "cuda")

    class_map = load_json_safe(os.path.join(root_dir, "datasets", "rvl_cdip", "metadata", "class_mapping.json"))
    num_classes = int(class_map.get("num_classes", 16))
    id2label = {int(k): v for k, v in (class_map.get("id2label") or {}).items()}
    class_names = [id2label[i] for i in range(num_classes)] if id2label else [f"class_{i}" for i in range(num_classes)]

    # Checkpoint storage guard
    ckpt_root = os.path.join(root_dir, "ml", "models", "rvl_cdip")
    os.makedirs(ckpt_root, exist_ok=True)
    cur_ckpt_bytes = DatasetStorageManager.dir_size_bytes(ckpt_root)
    if cur_ckpt_bytes > int(max_checkpoint_budget_gb * GB):
        raise RuntimeError(f"RVL-CDIP checkpoint directory exceeded {max_checkpoint_budget_gb} GB limit.")

    exp_ckpt_dir = os.path.join(ckpt_root, experiment_id)
    exp_eval_dir = os.path.join(root_dir, "ml", "evaluation", "rvl_cdip", experiment_id)
    os.makedirs(exp_ckpt_dir, exist_ok=True)
    os.makedirs(exp_eval_dir, exist_ok=True)

    prep_cfg_path = save_preprocessing_config(os.path.join(exp_ckpt_dir, "preprocessing_config.json"), image_size, aug_strength)

    train_ds = RVLCDIPDataset(root_dir, "train", build_transforms(image_size, is_train=True, aug_strength=aug_strength))
    val_ds = RVLCDIPDataset(root_dir, "validation", build_transforms(image_size, is_train=False))

    pin = (device.type == "cuda")
    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, num_workers=num_workers if len(train_ds) > 64 else 0, pin_memory=pin)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers if len(val_ds) > 64 else 0, pin_memory=pin)

    model, backbone_params, head_params = build_rvl_model(arch, num_classes=num_classes, pretrained=True)
    if init_checkpoint and os.path.isfile(init_checkpoint):
        ckpt = torch.load(init_checkpoint, map_location="cpu", weights_only=False)
        state = ckpt.get("model_state_dict", ckpt)
        model.load_state_dict(state, strict=False)

    model.to(device)
    param_count = sum(p.numel() for p in model.parameters())

    # Optional inverse-frequency class weights
    ce_weight = None
    if use_class_weights and len(train_ds) > 0:
        counts = np.zeros(num_classes, dtype=np.float32)
        for s in train_ds.samples:
            counts[int(s["label_id"])] += 1.0
        counts = np.maximum(counts, 1.0)
        weights = counts.sum() / (num_classes * counts)
        ce_weight = torch.tensor(weights, dtype=torch.float32, device=device)

    criterion = nn.CrossEntropyLoss(weight=ce_weight, label_smoothing=label_smoothing)

    # Start frozen if unfreeze_epoch > 0, else full differential LR
    if unfreeze_epoch > 0:
        _set_requires_grad(backbone_params, False)
    else:
        _set_requires_grad(backbone_params, True)

    optimizer = torch.optim.AdamW([
        {"params": backbone_params, "lr": lr * backbone_lr_mult},
        {"params": head_params, "lr": lr},
    ], weight_decay=weight_decay)

    if scheduler_type == "plateau":
        scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(optimizer, mode="max", factor=0.5, patience=1)
    else:
        scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(1, epochs))

    scaler = torch.amp.GradScaler("cuda", enabled=use_amp)
    if device.type == "cuda":
        torch.cuda.reset_peak_memory_stats(device)

    history: List[Dict[str, Any]] = []
    best_val_f1 = -1.0
    best_val_acc = 0.0
    best_epoch = 0
    best_ckpt_path = os.path.join(exp_ckpt_dir, "best_model.pt")
    no_improve = 0
    t_start = time.time()

    for epoch in range(1, epochs + 1):
        if unfreeze_epoch > 0 and epoch == unfreeze_epoch + 1:
            _set_requires_grad(backbone_params, True)

        model.train()
        tr_loss_sum, tr_correct, tr_total = 0.0, 0, 0
        optimizer.zero_grad(set_to_none=True)

        for step, (x, y, _) in enumerate(train_loader):
            x = x.to(device, non_blocking=True)
            y = y.to(device, non_blocking=True)
            with torch.amp.autocast("cuda", enabled=use_amp):
                logits = model(x)
                loss = criterion(logits, y) / max(1, grad_accum_steps)

            scaler.scale(loss).backward()
            if ((step + 1) % grad_accum_steps == 0) or (step + 1 == len(train_loader)):
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad(set_to_none=True)

            bs = x.size(0)
            tr_loss_sum += float(loss.item()) * max(1, grad_accum_steps) * bs
            preds = logits.argmax(dim=1)
            tr_correct += int((preds == y).sum().item())
            tr_total += bs

        tr_loss = tr_loss_sum / max(1, tr_total)
        tr_acc = tr_correct / max(1, tr_total)

        # Validation pass
        model.eval()
        va_loss_sum, va_total = 0.0, 0
        va_targets: List[int] = []
        va_preds: List[int] = []
        with torch.no_grad():
            for x, y, _ in val_loader:
                x = x.to(device, non_blocking=True)
                y = y.to(device, non_blocking=True)
                with torch.amp.autocast("cuda", enabled=use_amp):
                    logits = model(x)
                    loss = criterion(logits, y)
                bs = x.size(0)
                va_loss_sum += float(loss.item()) * bs
                va_total += bs
                va_targets.extend(y.cpu().tolist())
                va_preds.extend(logits.argmax(dim=1).cpu().tolist())

        va_loss = va_loss_sum / max(1, va_total)
        va_acc = float(np.mean(np.array(va_targets) == np.array(va_preds))) if va_total else 0.0
        va_mf1 = float(f1_score(va_targets, va_preds, average="macro", zero_division=0)) if va_total else 0.0

        if scheduler_type == "plateau":
            scheduler.step(va_mf1)
        else:
            scheduler.step()

        ep_rec = {
            "epoch": epoch,
            "train_loss": round(tr_loss, 4),
            "train_accuracy": round(tr_acc, 4),
            "val_loss": round(va_loss, 4),
            "val_accuracy": round(va_acc, 4),
            "val_macro_f1": round(va_mf1, 4),
            "lr_head": optimizer.param_groups[1]["lr"],
        }
        history.append(ep_rec)

        # Save best checkpoint using validation Macro-F1
        if va_mf1 > best_val_f1:
            best_val_f1 = va_mf1
            best_val_acc = va_acc
            best_epoch = epoch
            no_improve = 0
            torch.save({
                "experiment_id": experiment_id,
                "architecture": arch,
                "num_classes": num_classes,
                "class_names": class_names,
                "image_size": image_size,
                "epoch": epoch,
                "val_accuracy": va_acc,
                "val_macro_f1": va_mf1,
                "model_state_dict": copy.deepcopy(model.state_dict()),
            }, best_ckpt_path)
        else:
            no_improve += 1
            if no_improve >= early_stopping_patience:
                break

    elapsed_sec = round(time.time() - t_start, 2)
    peak_vram_mb = round(torch.cuda.max_memory_allocated(device) / MB, 2) if device.type == "cuda" else 0.0
    ckpt_size_mb = round(os.path.getsize(best_ckpt_path) / MB, 2) if os.path.isfile(best_ckpt_path) else 0.0

    summary = {
        "experiment_id": experiment_id,
        "architecture": arch,
        "device_used": str(device),
        "gpu_name": torch.cuda.get_device_name(0) if device.type == "cuda" else "CPU",
        "amp_enabled": use_amp,
        "seed": seed,
        "hyperparameters": {
            "image_size": image_size,
            "batch_size": batch_size,
            "grad_accum_steps": grad_accum_steps,
            "effective_batch_size": batch_size * grad_accum_steps,
            "epochs_planned": epochs,
            "epochs_ran": len(history),
            "lr": lr,
            "backbone_lr_mult": backbone_lr_mult,
            "weight_decay": weight_decay,
            "scheduler": scheduler_type,
            "label_smoothing": label_smoothing,
            "unfreeze_epoch": unfreeze_epoch,
            "aug_strength": aug_strength,
            "use_class_weights": use_class_weights,
        },
        "train_samples": len(train_ds),
        "val_samples": len(val_ds),
        "param_count": int(param_count),
        "checkpoint_path": os.path.relpath(best_ckpt_path, root_dir).replace("\\", "/"),
        "checkpoint_size_mb": ckpt_size_mb,
        "peak_vram_mb": peak_vram_mb,
        "training_duration_sec": elapsed_sec,
        "best_epoch": best_epoch,
        "best_val_accuracy": round(best_val_acc, 4),
        "best_val_macro_f1": round(best_val_f1, 4),
        "history": history,
    }
    save_json_atomic(os.path.join(exp_eval_dir, "train_history.json"), summary)
    return summary

