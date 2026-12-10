"""
CertiNexus AI — RVL-CDIP Reusable Document Image Preprocessing & DataLoader Pipeline

Provides:
- Aspect-ratio-preserving resize + light neutral border padding to model resolution.
- RGB conversion & pretrained ImageNet normalization (`mean=[0.485,0.456,0.406]`, `std=[0.229,0.224,0.225]`).
- Controlled structure-preserving training augmentations (rotation <=4°, mild affine,
  controlled brightness/contrast jitter, subtle Gaussian blur).
- Deterministic validation/test transforms.
- Corrupt-image safe PyTorch Dataset & persisted `preprocessing_config.json`.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List, Optional, Tuple

import torch
from PIL import Image, ImageOps
from torch.utils.data import Dataset
from torchvision import transforms

from ml.datasets.manager.manifest import save_json_atomic

PREPROCESSING_VERSION = "rvl-prep-v1.1"
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


class AspectPreservingPadResize:
    """Resize preserving aspect ratio so long edge fits `size`, then pad onto (size, size) canvas."""

    def __init__(self, size: int = 224, fill: Tuple[int, int, int] = (245, 245, 245)):
        self.size = int(size)
        self.fill = fill

    def __call__(self, img: Image.Image) -> Image.Image:
        rgb = img.convert("RGB")
        w, h = rgb.size
        if w <= 0 or h <= 0:
            return Image.new("RGB", (self.size, self.size), self.fill)
        scale = self.size / float(max(w, h))
        nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
        resized = rgb.resize((nw, nh), Image.Resampling.BILINEAR)
        canvas = Image.new("RGB", (self.size, self.size), self.fill)
        canvas.paste(resized, ((self.size - nw) // 2, (self.size - nh) // 2))
        return canvas


def build_transforms(
    image_size: int = 224,
    is_train: bool = True,
    aug_strength: str = "mild",
) -> transforms.Compose:
    ops: List[Any] = [AspectPreservingPadResize(image_size)]
    if is_train:
        deg = 3.5 if aug_strength == "mild" else 5.0
        ops.extend([
            transforms.RandomAffine(degrees=deg, translate=(0.03, 0.03), scale=(0.96, 1.04), fill=(245, 245, 245)),
            transforms.ColorJitter(brightness=0.14, contrast=0.18),
            transforms.RandomApply([transforms.GaussianBlur(kernel_size=3, sigma=(0.1, 0.9))], p=0.18),
        ])
    ops.extend([
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
    ])
    return transforms.Compose(ops)


def get_preprocessing_config(image_size: int = 224, aug_strength: str = "mild") -> Dict[str, Any]:
    return {
        "version": PREPROCESSING_VERSION,
        "image_size": image_size,
        "aspect_preserving_pad": True,
        "pad_fill_rgb": [245, 245, 245],
        "normalization": {"mean": IMAGENET_MEAN, "std": IMAGENET_STD},
        "train_augmentations": {
            "strength": aug_strength,
            "max_rotation_deg": 3.5 if aug_strength == "mild" else 5.0,
            "translate_frac": 0.03,
            "brightness_jitter": 0.14,
            "contrast_jitter": 0.18,
            "gaussian_blur_prob": 0.18,
        },
        "eval_deterministic": True,
    }


def save_preprocessing_config(out_path: str, image_size: int = 224, aug_strength: str = "mild") -> str:
    return save_json_atomic(out_path, get_preprocessing_config(image_size, aug_strength))


class RVLCDIPDataset(Dataset):
    """PyTorch Dataset backed by `datasets/rvl_cdip/splits/<split>.jsonl`."""

    def __init__(
        self,
        root_dir: str,
        split: str,
        transform: Optional[Any] = None,
        fallback_size: int = 224,
    ):
        self.root_dir = root_dir
        self.split = split
        self.transform = transform or build_transforms(image_size=fallback_size, is_train=(split == "train"))
        self.samples: List[Dict[str, Any]] = []

        jsonl_path = os.path.join(root_dir, "datasets", "rvl_cdip", "splits", f"{split}.jsonl")
        if os.path.isfile(jsonl_path):
            with open(jsonl_path, "r", encoding="utf-8") as f:
                for line in f:
                    if line.strip():
                        self.samples.append(json.loads(line))

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, int, str]:
        rec = self.samples[idx]
        img_path = os.path.join(self.root_dir, rec["image_path"])
        try:
            with Image.open(img_path) as im:
                rgb = ImageOps.exif_transpose(im).convert("RGB")
        except Exception:
            # Safe blank fallback so bad file never crashes a long GPU epoch
            rgb = Image.new("RGB", (224, 224), (245, 245, 245))
        tensor = self.transform(rgb)
        return tensor, int(rec["label_id"]), rec["sample_id"]
