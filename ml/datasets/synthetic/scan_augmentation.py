"""
CertiNexus AI — Realistic Scan & Camera Degradation Pipeline

Applies realistic but non-destructive document augmentations with seeded RNG:
- Skew / small rotation (-4.5° to +4.5°)
- Perspective warp (phone camera angle distortion)
- Uneven shadow & illumination gradient
- Gaussian / motion blur
- Salt-and-pepper / sensor speckle noise
- JPEG compression artifacts & low-contrast exposure shifts
Returns both augmented numpy image and full augmentation provenance metadata.
"""

from __future__ import annotations

import random
from typing import Any, Dict, Tuple

import cv2
import numpy as np


def apply_scan_augmentation(
    img_bgr: np.ndarray,
    seed: int = 42,
    severity: str = "medium",
) -> Tuple[np.ndarray, Dict[str, Any]]:
    """
    Apply realistic scan / smartphone camera degradations to a rendered BGR page image.
    `severity` in ('clean', 'light', 'medium', 'heavy').
    """
    if img_bgr is None or img_bgr.size == 0 or severity == "clean":
        return img_bgr, {"severity": "clean", "applied": []}

    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)
    h, w = img_bgr.shape[:2]
    out = img_bgr.copy()
    applied = []

    if severity == "light":
        rot_max, persp_max, blur_prob, noise_sigma, jpeg_q = 1.6, 0.012, 0.25, 4.0, (75, 92)
    elif severity == "heavy":
        rot_max, persp_max, blur_prob, noise_sigma, jpeg_q = 4.2, 0.032, 0.65, 11.0, (42, 65)
    else:
        rot_max, persp_max, blur_prob, noise_sigma, jpeg_q = 2.8, 0.022, 0.45, 7.0, (55, 80)

    # 1. Rotation / skew
    angle = rng.uniform(-rot_max, rot_max)
    M_rot = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle, 1.0)
    out = cv2.warpAffine(out, M_rot, (w, h), flags=cv2.INTER_LINEAR, borderValue=(245, 245, 243))
    applied.append({"op": "rotation", "angle_deg": round(angle, 2)})

    # 2. Slight smartphone perspective tilt
    if rng.random() < 0.7:
        dx = w * persp_max
        dy = h * persp_max
        src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
        dst = np.float32([
            [rng.uniform(0, dx), rng.uniform(0, dy)],
            [w - rng.uniform(0, dx), rng.uniform(0, dy)],
            [w - rng.uniform(0, dx), h - rng.uniform(0, dy)],
            [rng.uniform(0, dx), h - rng.uniform(0, dy)],
        ])
        M_p = cv2.getPerspectiveTransform(src, dst)
        out = cv2.warpPerspective(out, M_p, (w, h), borderValue=(244, 244, 240))
        applied.append({"op": "perspective_warp"})

    # 3. Uneven shadow / lighting illumination gradient
    if rng.random() < 0.65:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        cx, cy = rng.uniform(0.1, 0.9) * w, rng.uniform(0.1, 0.9) * h
        dist = np.sqrt(((xx - cx) / max(1.0, w)) ** 2 + ((yy - cy) / max(1.0, h)) ** 2)
        shade_strength = rng.uniform(0.08, 0.22 if severity != "heavy" else 0.30)
        illum = np.clip(1.0 - shade_strength * dist, 0.68, 1.05)[..., None]
        out = np.clip(out.astype(np.float32) * illum, 0, 255).astype(np.uint8)
        applied.append({"op": "shadow_gradient", "strength": round(shade_strength, 3)})

    # 4. Optical / motion blur
    if rng.random() < blur_prob:
        k = 3 if severity != "heavy" else rng.choice([3, 5])
        out = cv2.GaussianBlur(out, (k, k), 0)
        applied.append({"op": "gaussian_blur", "kernel": k})

    # 5. Sensor / paper grain noise
    if noise_sigma > 0:
        noise = np_rng.normal(0.0, noise_sigma, size=out.shape).astype(np.float32)
        out = np.clip(out.astype(np.float32) + noise, 0, 255).astype(np.uint8)
        applied.append({"op": "gaussian_noise", "sigma": noise_sigma})

    # 6. Contrast / brightness variation
    alpha = rng.uniform(0.84, 1.08)
    beta = rng.uniform(-14, 10)
    out = cv2.convertScaleAbs(out, alpha=alpha, beta=beta)
    applied.append({"op": "contrast_shift", "alpha": round(alpha, 3), "beta": round(beta, 1)})

    # 7. JPEG compression artifact pass
    q = rng.randint(jpeg_q[0], jpeg_q[1])
    ok, enc = cv2.imencode(".jpg", out, [int(cv2.IMWRITE_JPEG_QUALITY), q])
    if ok:
        dec = cv2.imdecode(enc, cv2.IMREAD_COLOR)
        if dec is not None:
            out = dec
            applied.append({"op": "jpeg_compression", "quality": q})

    return out, {"severity": severity, "seed": seed, "applied": applied}
