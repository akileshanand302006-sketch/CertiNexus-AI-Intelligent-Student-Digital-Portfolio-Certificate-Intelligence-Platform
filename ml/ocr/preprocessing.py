"""
CertiNexus AI — Image Preprocessing for OCR

Provides non-destructive image enhancement operations to improve OCR accuracy:
- Automatic orientation detection & 90/180/270 correction
- Document boundary detection & perspective warp
- Grayscale conversion
- Noise reduction (bilateral filter)
- Deskewing (Hough transform + minAreaRect fallback)
- Adaptive thresholding (for binarized branch only; non-destructive OCR branch preserves stamps/watermarks)
- Contrast enhancement (CLAHE) & illumination shadow normalization
- Resolution normalization
- Multi-page PDF rendering via PyMuPDF
"""

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np


@dataclass
class PreprocessingResult:
    """Result of image preprocessing."""
    original_image: np.ndarray
    processed_image: np.ndarray
    steps_applied: List[str] = field(default_factory=list)
    metadata: Dict = field(default_factory=dict)

    @property
    def original_size(self) -> Tuple[int, int]:
        return self.original_image.shape[:2]

    @property
    def processed_size(self) -> Tuple[int, int]:
        return self.processed_image.shape[:2]


class ImagePreprocessor:
    """
    Certificate image preprocessor for OCR enhancement.

    Applies a configurable pipeline of image processing steps
    to maximize OCR accuracy on certificate documents.

    Parameters
    ----------
    target_dpi : int
        Target resolution for normalization (default: 300 DPI).
    denoise_strength : int
        Bilateral filter diameter (higher = more smoothing).
    clahe_clip_limit : float
        CLAHE contrast limit (higher = more contrast).
    clahe_grid_size : tuple
        CLAHE tile grid size.
    adaptive_block_size : int
        Block size for adaptive thresholding (must be odd).
    adaptive_c : int
        Constant subtracted from adaptive threshold mean.
    enable_deskew : bool
        Whether to attempt automatic deskewing.
    deskew_angle_threshold : float
        Maximum deskew angle in degrees (larger angles are ignored).
    """

    def __init__(
        self,
        target_dpi: int = 300,
        denoise_strength: int = 9,
        clahe_clip_limit: float = 2.0,
        clahe_grid_size: Tuple[int, int] = (8, 8),
        adaptive_block_size: int = 11,
        adaptive_c: int = 2,
        enable_deskew: bool = True,
        deskew_angle_threshold: float = 15.0,
    ):
        self.target_dpi = target_dpi
        self.denoise_strength = denoise_strength
        self.clahe_clip_limit = clahe_clip_limit
        self.clahe_grid_size = clahe_grid_size
        self.adaptive_block_size = adaptive_block_size
        self.adaptive_c = adaptive_c
        self.enable_deskew = enable_deskew
        self.deskew_angle_threshold = deskew_angle_threshold

    def preprocess(
        self,
        image: np.ndarray,
        steps: Optional[List[str]] = None,
    ) -> PreprocessingResult:
        """
        Apply preprocessing pipeline to an image.

        Parameters
        ----------
        image : np.ndarray
            Input image (BGR or grayscale).
        steps : list of str, optional
            Specific steps to apply. If None, applies full pipeline:
            ["grayscale", "denoise", "clahe", "deskew", "normalize_size"]

        Returns
        -------
        result : PreprocessingResult
        """
        if steps is None:
            steps = [
                "grayscale", "denoise", "clahe",
                "deskew", "normalize_size"
            ]

        result = PreprocessingResult(
            original_image=image.copy(),
            processed_image=image.copy(),
        )

        step_map = {
            "orientation": self._correct_orientation,
            "perspective": self._perspective_correct,
            "grayscale": self._to_grayscale,
            "denoise": self._denoise,
            "clahe": self._apply_clahe,
            "shadow_remove": self._remove_shadows,
            "deskew": self._deskew,
            "threshold": self._adaptive_threshold,
            "normalize_size": self._normalize_size,
        }

        for step_name in steps:
            if step_name in step_map:
                result.processed_image = step_map[step_name](
                    result.processed_image, result.metadata
                )
                result.steps_applied.append(step_name)

        return result

    def preprocess_for_ocr(self, image: np.ndarray) -> PreprocessingResult:
        """
        Non-destructive enhancement pipeline for layout-aware OCR.
        Preserves color channels, watermarks, stamps, and signatures while
        correcting perspective/skew, normalizing resolution, and improving contrast.
        """
        return self.preprocess(
            image,
            steps=["perspective", "deskew", "clahe", "normalize_size"],
        )

    def _correct_orientation(self, image: np.ndarray, metadata: Dict) -> np.ndarray:
        """
        Detect and correct 90-degree orientation issues using horizontal vs vertical
        gradient energy (text lines create stronger vertical edges along horizontal baselines).
        """
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if len(image.shape) == 3 else image
        h, w = gray.shape[:2]
        if min(h, w) < 60:
            metadata["orientation_angle"] = 0
            return image

        # Compare horizontal projection variance vs vertical projection variance
        edges = cv2.Canny(gray, 50, 150)
        horiz_proj = np.sum(edges, axis=1, dtype=np.float64)
        vert_proj = np.sum(edges, axis=0, dtype=np.float64)
        horiz_var = float(np.var(horiz_proj / max(w, 1)))
        vert_var = float(np.var(vert_proj / max(h, 1)))

        # Only rotate if vertical-line projection strongly dominates (portrait text rotated 90 deg)
        # and image isn't a square-ish table with strong vertical grid borders
        if vert_var > horiz_var * 2.4 and w > h * 1.15:
            rotated = cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE)
            metadata["orientation_angle"] = 90
            return rotated
        metadata["orientation_angle"] = 0
        return image

    def _perspective_correct(self, image: np.ndarray, metadata: Dict) -> np.ndarray:
        """
        Detect a clear 4-corner document boundary on a contrasting background
        and apply perspective correction. Skips safely for full-bleed scans.
        """
        h, w = image.shape[:2]
        if min(h, w) < 150:
            metadata["perspective_corrected"] = False
            return image

        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if len(image.shape) == 3 else image
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        edges = cv2.Canny(blurred, 40, 140)
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
        closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel)

        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            metadata["perspective_corrected"] = False
            return image

        img_area = float(h * w)
        best_quad = None
        best_area = 0.0
        for cnt in sorted(contours, key=cv2.contourArea, reverse=True)[:5]:
            area = cv2.contourArea(cnt)
            if area < img_area * 0.35 or area > img_area * 0.96:
                continue
            peri = cv2.arcLength(cnt, True)
            approx = cv2.approxPolyDP(cnt, 0.02 * peri, True)
            if len(approx) == 4 and cv2.isContourConvex(approx):
                if area > best_area:
                    best_area = area
                    best_quad = approx.reshape(4, 2).astype(np.float32)

        if best_quad is None:
            metadata["perspective_corrected"] = False
            return image

        # Order corners: top-left, top-right, bottom-right, bottom-left
        s = best_quad.sum(axis=1)
        diff = np.diff(best_quad, axis=1)
        rect = np.zeros((4, 2), dtype=np.float32)
        rect[0] = best_quad[np.argmin(s)]
        rect[2] = best_quad[np.argmax(s)]
        rect[1] = best_quad[np.argmin(diff)]
        rect[3] = best_quad[np.argmax(diff)]

        (tl, tr, br, bl) = rect
        width_a = float(np.linalg.norm(br - bl))
        width_b = float(np.linalg.norm(tr - tl))
        max_w = max(int(width_a), int(width_b))
        height_a = float(np.linalg.norm(tr - br))
        height_b = float(np.linalg.norm(tl - bl))
        max_h = max(int(height_a), int(height_b))

        if max_w < 100 or max_h < 100:
            metadata["perspective_corrected"] = False
            return image

        # Skip if quad is already nearly axis-aligned full rectangle
        if best_area > img_area * 0.92:
            metadata["perspective_corrected"] = False
            return image

        dst = np.array(
            [[0, 0], [max_w - 1, 0], [max_w - 1, max_h - 1], [0, max_h - 1]],
            dtype=np.float32,
        )
        matrix = cv2.getPerspectiveTransform(rect, dst)
        warped = cv2.warpPerspective(image, matrix, (max_w, max_h), flags=cv2.INTER_CUBIC)
        metadata["perspective_corrected"] = True
        return warped

    def _remove_shadows(self, image: np.ndarray, metadata: Dict) -> np.ndarray:
        """Non-destructive illumination normalization for uneven phone scan lighting."""
        if len(image.shape) == 3:
            planes = cv2.split(image)
            out_planes = []
            kernel = np.ones((15, 15), np.uint8)
            for p in planes:
                dilated = cv2.dilate(p, kernel)
                bg = cv2.medianBlur(dilated, 21)
                diff = 255 - cv2.absdiff(p, bg)
                norm = cv2.normalize(diff, None, alpha=0, beta=255, norm_type=cv2.NORM_MINMAX)
                out_planes.append(norm)
            metadata["shadow_normalized"] = True
            return cv2.merge(out_planes)
        kernel = np.ones((15, 15), np.uint8)
        dilated = cv2.dilate(image, kernel)
        bg = cv2.medianBlur(dilated, 21)
        diff = 255 - cv2.absdiff(image, bg)
        metadata["shadow_normalized"] = True
        return cv2.normalize(diff, None, alpha=0, beta=255, norm_type=cv2.NORM_MINMAX)

    @staticmethod
    def pdf_to_images(pdf_path: str, dpi: int = 220, max_pages: int = 30) -> List[np.ndarray]:
        """Render PDF pages to BGR numpy images at the specified DPI using PyMuPDF."""
        import fitz

        images: List[np.ndarray] = []
        doc = fitz.open(pdf_path)
        try:
            for idx, page in enumerate(doc):
                if idx >= max_pages:
                    break
                pix = page.get_pixmap(dpi=dpi)
                img_bytes = pix.tobytes("png")
                nparr = np.frombuffer(img_bytes, np.uint8)
                img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                if img is not None:
                    images.append(img)
        finally:
            doc.close()
        return images

    def _to_grayscale(self, image: np.ndarray,
                      metadata: Dict) -> np.ndarray:
        """Convert to grayscale if needed."""
        if len(image.shape) == 3 and image.shape[2] == 3:
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
            metadata["converted_to_grayscale"] = True
            return gray
        elif len(image.shape) == 3 and image.shape[2] == 4:
            gray = cv2.cvtColor(image, cv2.COLOR_BGRA2GRAY)
            metadata["converted_to_grayscale"] = True
            return gray
        metadata["converted_to_grayscale"] = False
        return image

    def _denoise(self, image: np.ndarray,
                 metadata: Dict) -> np.ndarray:
        """Apply bilateral filtering for noise reduction while
        preserving edges."""
        if len(image.shape) == 2:
            # Grayscale
            denoised = cv2.bilateralFilter(
                image,
                d=self.denoise_strength,
                sigmaColor=75,
                sigmaSpace=75,
            )
        else:
            denoised = cv2.bilateralFilter(
                image,
                d=self.denoise_strength,
                sigmaColor=75,
                sigmaSpace=75,
            )
        metadata["denoise_strength"] = self.denoise_strength
        return denoised

    def _apply_clahe(self, image: np.ndarray,
                     metadata: Dict) -> np.ndarray:
        """Apply Contrast Limited Adaptive Histogram Equalization."""
        if len(image.shape) == 3:
            # Convert to LAB, apply CLAHE to L channel
            lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
            clahe = cv2.createCLAHE(
                clipLimit=self.clahe_clip_limit,
                tileGridSize=self.clahe_grid_size,
            )
            lab[:, :, 0] = clahe.apply(lab[:, :, 0])
            enhanced = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
        else:
            clahe = cv2.createCLAHE(
                clipLimit=self.clahe_clip_limit,
                tileGridSize=self.clahe_grid_size,
            )
            enhanced = clahe.apply(image)
        metadata["clahe_clip_limit"] = self.clahe_clip_limit
        return enhanced

    def _deskew(self, image: np.ndarray,
                metadata: Dict) -> np.ndarray:
        """Deskew image using Hough line detection."""
        if not self.enable_deskew:
            metadata["deskew_applied"] = False
            return image

        # Ensure grayscale for edge detection
        if len(image.shape) == 3:
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        else:
            gray = image

        # Edge detection
        edges = cv2.Canny(gray, 50, 150, apertureSize=3)

        # Hough line detection
        lines = cv2.HoughLinesP(
            edges,
            rho=1,
            theta=np.pi / 180,
            threshold=100,
            minLineLength=min(image.shape[:2]) // 4,
            maxLineGap=10,
        )

        if lines is None or len(lines) == 0:
            metadata["deskew_applied"] = False
            metadata["deskew_angle"] = 0.0
            return image

        # Calculate dominant angle
        angles = []
        for line in lines:
            x1, y1, x2, y2 = line[0]
            angle = math.degrees(math.atan2(y2 - y1, x2 - x1))
            # Only consider near-horizontal lines
            if abs(angle) < self.deskew_angle_threshold:
                angles.append(angle)

        if not angles:
            metadata["deskew_applied"] = False
            metadata["deskew_angle"] = 0.0
            return image

        median_angle = np.median(angles)

        # Only deskew if angle is significant
        if abs(median_angle) < 0.5:
            metadata["deskew_applied"] = False
            metadata["deskew_angle"] = float(median_angle)
            return image

        # Rotate image
        h, w = image.shape[:2]
        center = (w // 2, h // 2)
        M = cv2.getRotationMatrix2D(center, median_angle, 1.0)
        rotated = cv2.warpAffine(
            image, M, (w, h),
            flags=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_REPLICATE,
        )

        metadata["deskew_applied"] = True
        metadata["deskew_angle"] = float(median_angle)
        return rotated

    def _adaptive_threshold(self, image: np.ndarray,
                            metadata: Dict) -> np.ndarray:
        """Apply adaptive thresholding for binarization."""
        if len(image.shape) == 3:
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        else:
            gray = image

        thresh = cv2.adaptiveThreshold(
            gray,
            maxValue=255,
            adaptiveMethod=cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            thresholdType=cv2.THRESH_BINARY,
            blockSize=self.adaptive_block_size,
            C=self.adaptive_c,
        )
        metadata["threshold_applied"] = True
        return thresh

    def _normalize_size(self, image: np.ndarray,
                        metadata: Dict) -> np.ndarray:
        """
        Normalize image size — ensure minimum resolution
        for OCR without excessive upscaling.
        """
        h, w = image.shape[:2]
        min_dim = 800  # Minimum dimension for OCR
        max_dim = 4000  # Maximum dimension to prevent memory issues

        metadata["original_dimensions"] = (h, w)

        # Upscale if too small
        if min(h, w) < min_dim:
            scale = min_dim / min(h, w)
            new_w = int(w * scale)
            new_h = int(h * scale)
            image = cv2.resize(
                image, (new_w, new_h), interpolation=cv2.INTER_CUBIC
            )
            metadata["upscaled"] = True
            metadata["scale_factor"] = scale

        # Downscale if too large
        elif max(h, w) > max_dim:
            scale = max_dim / max(h, w)
            new_w = int(w * scale)
            new_h = int(h * scale)
            image = cv2.resize(
                image, (new_w, new_h), interpolation=cv2.INTER_AREA
            )
            metadata["downscaled"] = True
            metadata["scale_factor"] = scale
        else:
            metadata["resize_applied"] = False

        metadata["final_dimensions"] = image.shape[:2]
        return image

    def compute_quality_score(self, image: np.ndarray) -> Dict:
        """
        Compute image quality metrics for OCR suitability.

        Returns
        -------
        dict with keys:
            - sharpness : float (Laplacian variance, higher = sharper)
            - contrast : float (std deviation, higher = more contrast)
            - brightness : float (mean pixel value, 0-255)
            - noise_estimate : float (lower = cleaner)
            - quality_score : float (0-100 composite score)
            - quality_level : str ("high", "medium", "low")
        """
        if len(image.shape) == 3:
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        else:
            gray = image

        # Sharpness (Laplacian variance)
        laplacian = cv2.Laplacian(gray, cv2.CV_64F)
        sharpness = float(laplacian.var())

        # Contrast (std deviation)
        contrast = float(gray.std())

        # Brightness (mean)
        brightness = float(gray.mean())

        # Noise estimate (using difference between original and smoothed)
        smoothed = cv2.GaussianBlur(gray, (5, 5), 0)
        noise = float(np.abs(
            gray.astype(float) - smoothed.astype(float)
        ).mean())

        # Composite quality score (0-100)
        # Sharpness: ideal > 100
        sharpness_score = min(sharpness / 100, 1.0) * 30
        # Contrast: ideal > 50
        contrast_score = min(contrast / 50, 1.0) * 25
        # Brightness: ideal 100-180
        brightness_deviation = abs(brightness - 140) / 140
        brightness_score = (1 - min(brightness_deviation, 1.0)) * 25
        # Noise: ideal < 5
        noise_score = max(1 - noise / 10, 0) * 20

        quality_score = (
            sharpness_score + contrast_score +
            brightness_score + noise_score
        )

        quality_level = (
            "high" if quality_score >= 70 else
            "medium" if quality_score >= 40 else
            "low"
        )

        return {
            "sharpness": round(sharpness, 2),
            "contrast": round(contrast, 2),
            "brightness": round(brightness, 2),
            "noise_estimate": round(noise, 2),
            "quality_score": round(quality_score, 1),
            "quality_level": quality_level,
        }
