"""
CertiNexus AI — Layout-Aware Document Understanding & OCR Engine

Provides an engine-agnostic layout-aware OCR and document structure pipeline:
- Abstraction layer (`OCREngineAdapter`) with RapidOCR (PP-OCRv4 ONNX) primary
  and EasyOCR fallback/bilingual support.
- Hybrid PyMuPDF native PDF + raster OCR fallback per page.
- Column-aware reading-order reconstruction (XY-cut / column gutter detection).
- Spatial table reconstruction (PyMuPDF `find_tables()` + coordinate grid clustering).
- Block typing (`header`, `footer`, `title`, `paragraph`, `list`, `key_value`,
  `table`, `qr_code`, `signature`, `stamp`).
- Normalized `[0..1]` and pixel bounding boxes preserved for visual grounding.
"""

from __future__ import annotations

import logging
import os
import re
import time
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

from ml.ocr.preprocessing import ImagePreprocessor

logger = logging.getLogger("certinexus.layout_ocr")


# =============================================================================
# Structured Layout Data Models
# =============================================================================

@dataclass
class LayoutWord:
    text: str
    bbox: List[float]  # [x0, y0, x1, y1] in page pixels/points
    norm_bbox: List[float]  # [x0, y0, x1, y1] in [0.0, 1.0]
    confidence: float = 1.0
    page_number: int = 1

    def to_dict(self) -> Dict[str, Any]:
        return {
            "text": self.text,
            "bbox": [round(float(v), 2) for v in self.bbox],
            "norm_bbox": [round(float(v), 4) for v in self.norm_bbox],
            "confidence": round(float(self.confidence), 4),
            "page_number": self.page_number,
        }


@dataclass
class LayoutBlock:
    block_id: str
    page_number: int
    bbox: List[float]  # [x0, y0, x1, y1]
    norm_bbox: List[float]  # [x0, y0, x1, y1] normalized to [0, 1]
    text: str
    block_type: str = "paragraph"  # title, header, footer, paragraph, list, key_value, table, qr_code, signature, stamp
    reading_order: int = 0
    confidence: float = 1.0
    table_id: Optional[str] = None
    row_idx: Optional[int] = None
    col_idx: Optional[int] = None
    font_size: Optional[float] = None
    is_bold: bool = False
    words: List[LayoutWord] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "block_id": self.block_id,
            "page_number": self.page_number,
            "bbox": [round(float(v), 2) for v in self.bbox],
            "norm_bbox": [round(float(v), 4) for v in self.norm_bbox],
            "text": self.text,
            "block_type": self.block_type,
            "reading_order": self.reading_order,
            "confidence": round(float(self.confidence), 4),
            "table_id": self.table_id,
            "row_idx": self.row_idx,
            "col_idx": self.col_idx,
            "font_size": round(float(self.font_size), 2) if self.font_size is not None else None,
            "is_bold": self.is_bold,
        }


@dataclass
class TableCell:
    row: int
    col: int
    text: str
    bbox: List[float]
    norm_bbox: List[float]
    row_span: int = 1
    col_span: int = 1
    confidence: float = 1.0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "row": self.row,
            "col": self.col,
            "row_span": self.row_span,
            "col_span": self.col_span,
            "text": self.text,
            "bbox": [round(float(v), 2) for v in self.bbox],
            "norm_bbox": [round(float(v), 4) for v in self.norm_bbox],
            "confidence": round(float(self.confidence), 4),
        }


@dataclass
class ExtractedTable:
    table_id: str
    page_number: int
    bbox: List[float]
    norm_bbox: List[float]
    headers: List[str]
    rows: List[List[str]]
    cells: List[TableCell] = field(default_factory=list)
    num_rows: int = 0
    num_cols: int = 0
    extraction_method: str = "spatial_clustering"

    def to_dict(self) -> Dict[str, Any]:
        return {
            "table_id": self.table_id,
            "page_number": self.page_number,
            "bbox": [round(float(v), 2) for v in self.bbox],
            "norm_bbox": [round(float(v), 4) for v in self.norm_bbox],
            "headers": self.headers,
            "rows": self.rows,
            "cells": [c.to_dict() for c in self.cells],
            "num_rows": self.num_rows,
            "num_cols": self.num_cols,
            "extraction_method": self.extraction_method,
        }


@dataclass
class PageLayout:
    page_number: int
    width: float
    height: float
    is_native_pdf: bool
    engine_used: str
    blocks: List[LayoutBlock] = field(default_factory=list)
    tables: List[ExtractedTable] = field(default_factory=list)
    raw_text: str = ""
    reading_order_text: str = ""
    quality_metrics: Dict[str, Any] = field(default_factory=dict)
    qr_codes: List[Dict[str, Any]] = field(default_factory=list)
    visual_indicators: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "page_number": self.page_number,
            "width": round(float(self.width), 2),
            "height": round(float(self.height), 2),
            "is_native_pdf": self.is_native_pdf,
            "engine_used": self.engine_used,
            "blocks": [b.to_dict() for b in self.blocks],
            "tables": [t.to_dict() for t in self.tables],
            "raw_text": self.raw_text,
            "reading_order_text": self.reading_order_text,
            "quality_metrics": self.quality_metrics,
            "qr_codes": self.qr_codes,
            "visual_indicators": self.visual_indicators,
        }


@dataclass
class DocumentLayout:
    file_path: str
    file_type: str
    page_count: int
    pages: List[PageLayout] = field(default_factory=list)
    full_text: str = ""
    reading_order_text: str = ""
    all_blocks: List[LayoutBlock] = field(default_factory=list)
    all_tables: List[ExtractedTable] = field(default_factory=list)
    avg_confidence: float = 0.0
    engines_used: List[str] = field(default_factory=list)
    processing_time_ms: float = 0.0
    warnings: List[str] = field(default_factory=list)

    def to_legacy_regions(self) -> List[Dict[str, Any]]:
        """Convert layout blocks into frontend/legacy compatible region dicts with normalized bboxes."""
        regions: List[Dict[str, Any]] = []
        for b in self.all_blocks:
            x0, y0, x1, y1 = b.bbox
            regions.append({
                "block_id": b.block_id,
                "text": b.text,
                "confidence": round(float(b.confidence), 4),
                "bbox": [[int(x0), int(y0)], [int(x1), int(y0)], [int(x1), int(y1)], [int(x0), int(y1)]],
                "rect_bbox": [round(float(v), 2) for v in b.bbox],
                "norm_bbox": [round(float(v), 4) for v in b.norm_bbox],
                "page": b.page_number,
                "block_type": b.block_type,
                "reading_order": b.reading_order,
                "table_id": b.table_id,
                "row_idx": b.row_idx,
                "col_idx": b.col_idx,
            })
        return regions

    def to_dict(self) -> Dict[str, Any]:
        return {
            "file_path": self.file_path,
            "file_type": self.file_type,
            "page_count": self.page_count,
            "pages": [p.to_dict() for p in self.pages],
            "full_text": self.full_text,
            "reading_order_text": self.reading_order_text,
            "all_tables": [t.to_dict() for t in self.all_tables],
            "avg_confidence": round(float(self.avg_confidence), 4),
            "engines_used": self.engines_used,
            "processing_time_ms": round(float(self.processing_time_ms), 2),
            "warnings": self.warnings,
        }


# =============================================================================
# OCR Engine Abstraction Layer
# =============================================================================

class OCREngineAdapter(ABC):
    """Abstract interface so underlying OCR engines can be swapped cleanly."""

    name: str = "base"

    @abstractmethod
    def detect_and_recognize(self, image: np.ndarray, page_number: int = 1) -> List[LayoutWord]:
        """Return detected text lines/words with bounding boxes and confidence."""


class RapidOCRAdapter(OCREngineAdapter):
    """Primary visual OCR adapter backed by RapidOCR (PP-OCRv4 ONNXRuntime)."""

    name = "rapidocr_ppocrv4"

    def __init__(self):
        self._engine = None

    def _ensure_engine(self):
        if self._engine is None:
            from rapidocr_onnxruntime import RapidOCR
            self._engine = RapidOCR()

    def detect_and_recognize(self, image: np.ndarray, page_number: int = 1) -> List[LayoutWord]:
        self._ensure_engine()
        h, w = image.shape[:2]
        if w <= 0 or h <= 0:
            return []

        result, _ = self._engine(image)
        if not result:
            return []

        words: List[LayoutWord] = []
        for item in result:
            # item = [quad_points, text, score]
            if not item or len(item) < 3:
                continue
            pts, text, conf = item[0], str(item[1]).strip(), float(item[2])
            if not text:
                continue
            xs = [float(p[0]) for p in pts]
            ys = [float(p[1]) for p in pts]
            x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
            norm = [
                max(0.0, min(1.0, x0 / w)),
                max(0.0, min(1.0, y0 / h)),
                max(0.0, min(1.0, x1 / w)),
                max(0.0, min(1.0, y1 / h)),
            ]
            words.append(LayoutWord(
                text=text,
                bbox=[x0, y0, x1, y1],
                norm_bbox=norm,
                confidence=conf,
                page_number=page_number,
            ))
        return words


class EasyOCRAdapter(OCREngineAdapter):
    """Fallback / bilingual OCR adapter backed by EasyOCR (CRAFT + CRNN)."""

    name = "easyocr_craft_crnn"

    def __init__(self, languages: Optional[List[str]] = None, gpu: bool = False):
        self.languages = languages or ["en"]
        self.gpu = gpu
        self._reader = None

    def _ensure_reader(self):
        if self._reader is None:
            import easyocr
            self._reader = easyocr.Reader(self.languages, gpu=self.gpu, verbose=False)

    def detect_and_recognize(self, image: np.ndarray, page_number: int = 1) -> List[LayoutWord]:
        self._ensure_reader()
        h, w = image.shape[:2]
        if w <= 0 or h <= 0:
            return []

        results = self._reader.readtext(image, detail=1, paragraph=False)
        words: List[LayoutWord] = []
        for pts, text, conf in results:
            txt = str(text).strip()
            if not txt:
                continue
            xs = [float(p[0]) for p in pts]
            ys = [float(p[1]) for p in pts]
            x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
            norm = [
                max(0.0, min(1.0, x0 / w)),
                max(0.0, min(1.0, y0 / h)),
                max(0.0, min(1.0, x1 / w)),
                max(0.0, min(1.0, y1 / h)),
            ]
            words.append(LayoutWord(
                text=txt,
                bbox=[x0, y0, x1, y1],
                norm_bbox=norm,
                confidence=float(conf),
                page_number=page_number,
            ))
        return words


# =============================================================================
# Spatial Layout & Table Reconstruction
# =============================================================================

class LayoutReconstructor:
    """
    Reconstructs column-aware reading order, block types, and structured tables
    from raw OCR or native PDF text tokens without flattening multi-column pages.
    """

    @staticmethod
    def _norm_box(bbox: List[float], width: float, height: float) -> List[float]:
        w = max(float(width), 1.0)
        h = max(float(height), 1.0)
        return [
            max(0.0, min(1.0, bbox[0] / w)),
            max(0.0, min(1.0, bbox[1] / h)),
            max(0.0, min(1.0, bbox[2] / w)),
            max(0.0, min(1.0, bbox[3] / h)),
        ]

    @classmethod
    def _cluster_into_rows(cls, items: List[LayoutWord], y_tol_ratio: float = 0.55) -> List[List[LayoutWord]]:
        """Group words/spans sharing a horizontal baseline into visual rows."""
        if not items:
            return []
        sorted_items = sorted(items, key=lambda w: ((w.bbox[1] + w.bbox[3]) / 2.0, w.bbox[0]))
        rows: List[List[LayoutWord]] = []
        current_row: List[LayoutWord] = [sorted_items[0]]
        row_y_center = (sorted_items[0].bbox[1] + sorted_items[0].bbox[3]) / 2.0
        row_height = max(sorted_items[0].bbox[3] - sorted_items[0].bbox[1], 8.0)

        for item in sorted_items[1:]:
            yc = (item.bbox[1] + item.bbox[3]) / 2.0
            ih = max(item.bbox[3] - item.bbox[1], 8.0)
            tol = max(row_height, ih) * y_tol_ratio
            if abs(yc - row_y_center) <= tol:
                current_row.append(item)
                # Update running average center & height
                row_y_center = sum((w.bbox[1] + w.bbox[3]) / 2.0 for w in current_row) / len(current_row)
                row_height = sum(max(w.bbox[3] - w.bbox[1], 8.0) for w in current_row) / len(current_row)
            else:
                rows.append(sorted(current_row, key=lambda w: w.bbox[0]))
                current_row = [item]
                row_y_center = yc
                row_height = ih
        if current_row:
            rows.append(sorted(current_row, key=lambda w: w.bbox[0]))
        return rows

    @classmethod
    def detect_two_column_gutter(cls, items: List[LayoutWord], width: float, height: float) -> Optional[float]:
        """
        Detect if a page body uses a two-column layout (common in resumes and
        multi-column marksheets) by finding a clear vertical whitespace gutter
        between x=0.25*W and x=0.72*W.
        """
        if len(items) < 8 or width <= 0:
            return None

        # Only examine body items (exclude top 14% header banner and bottom 8% footer)
        body = [
            w for w in items
            if w.norm_bbox[1] >= 0.14 and w.norm_bbox[3] <= 0.92
            and (w.norm_bbox[2] - w.norm_bbox[0]) < 0.58  # exclude full-width lines
        ]
        if len(body) < 6:
            return None

        # Build 1D horizontal occupancy histogram over 100 bins
        bins = np.zeros(100, dtype=np.int32)
        for w in body:
            b0 = max(0, min(99, int(w.norm_bbox[0] * 100)))
            b1 = max(b0, min(99, int(w.norm_bbox[2] * 100)))
            bins[b0:b1 + 1] += 1

        # Search for a zero/near-zero valley in [25, 72]
        search_slice = bins[25:73]
        min_val = int(np.min(search_slice))
        if min_val > 1:
            return None

        zero_indices = np.where(search_slice <= min_val)[0] + 25
        # Find longest contiguous valley
        best_run: List[int] = []
        cur_run: List[int] = []
        for idx in zero_indices:
            if not cur_run or idx == cur_run[-1] + 1:
                cur_run.append(int(idx))
            else:
                if len(cur_run) > len(best_run):
                    best_run = cur_run
                cur_run = [int(idx)]
        if len(cur_run) > len(best_run):
            best_run = cur_run

        if len(best_run) < 2:
            return None

        gutter_norm = (best_run[0] + best_run[-1]) / 200.0
        left_count = sum(1 for w in body if (w.norm_bbox[0] + w.norm_bbox[2]) / 2.0 < gutter_norm)
        right_count = sum(1 for w in body if (w.norm_bbox[0] + w.norm_bbox[2]) / 2.0 >= gutter_norm)
        if left_count >= 3 and right_count >= 3:
            return gutter_norm * width
        return None

    @classmethod
    def reconstruct_reading_order(
        cls,
        items: List[LayoutWord],
        width: float,
        height: float,
        page_number: int = 1,
    ) -> List[LayoutBlock]:
        """
        Convert raw OCR words/lines into reading-order LayoutBlocks,
        preserving multi-column order instead of reading straight across gutters.
        """
        if not items:
            return []

        gutter_x = cls.detect_two_column_gutter(items, width, height)
        blocks: List[LayoutBlock] = []

        if gutter_x is not None:
            # Split into top full-width header, left column, right column, bottom footer
            top_items: List[LayoutWord] = []
            left_items: List[LayoutWord] = []
            right_items: List[LayoutWord] = []
            bottom_items: List[LayoutWord] = []

            for w in items:
                xc = (w.bbox[0] + w.bbox[2]) / 2.0
                spans_gutter = w.bbox[0] < gutter_x - 8 and w.bbox[2] > gutter_x + 8
                if w.norm_bbox[1] < 0.14 or (spans_gutter and w.norm_bbox[1] < 0.5):
                    top_items.append(w)
                elif w.norm_bbox[3] > 0.92 or spans_gutter:
                    bottom_items.append(w)
                elif xc < gutter_x:
                    left_items.append(w)
                else:
                    right_items.append(w)

            ordered_groups = [top_items, left_items, right_items, bottom_items]
        else:
            ordered_groups = [items]

        order_idx = 0
        for group in ordered_groups:
            if not group:
                continue
            rows = cls._cluster_into_rows(group)
            for row in rows:
                # Merge tokens in same row that are horizontally close, or keep row as block
                text = " ".join(w.text for w in row).strip()
                if not text:
                    continue
                x0 = min(w.bbox[0] for w in row)
                y0 = min(w.bbox[1] for w in row)
                x1 = max(w.bbox[2] for w in row)
                y1 = max(w.bbox[3] for w in row)
                norm = cls._norm_box([x0, y0, x1, y1], width, height)
                avg_conf = sum(w.confidence for w in row) / len(row)
                btype = cls._classify_block_type(text, norm, len(row))

                blocks.append(LayoutBlock(
                    block_id=f"p{page_number}_b{order_idx}",
                    page_number=page_number,
                    bbox=[x0, y0, x1, y1],
                    norm_bbox=norm,
                    text=text,
                    block_type=btype,
                    reading_order=order_idx,
                    confidence=avg_conf,
                    words=row,
                ))
                order_idx += 1

        return blocks

    @staticmethod
    def _classify_block_type(text: str, norm_bbox: List[float], token_count: int) -> str:
        t_strip = text.strip()
        if norm_bbox[1] < 0.10 and len(t_strip) < 120:
            return "header"
        if norm_bbox[3] > 0.92 and len(t_strip) < 120:
            return "footer"
        if re.match(r"^[•\-\*]\s+|^\d+[\.\)]\s+", t_strip):
            return "list"
        if ":" in t_strip and len(t_strip.split(":", 1)[0]) <= 35 and len(t_strip) < 140:
            return "key_value"
        if token_count >= 3 and re.search(r"\b\d{1,3}\b", t_strip) and len(t_strip) < 180:
            return "table_row_candidate"
        if t_strip.isupper() and len(t_strip) <= 80:
            return "title"
        return "paragraph"

    @classmethod
    def reconstruct_tables_from_words(
        cls,
        words: List[LayoutWord],
        width: float,
        height: float,
        page_number: int = 1,
    ) -> List[ExtractedTable]:
        """
        Reconstruct aligned multi-column tabular regions from OCR word boxes.
        Clusters horizontal rows with >= 3 separated columns into a structured grid.
        """
        if len(words) < 6:
            return []

        rows = cls._cluster_into_rows(words, y_tol_ratio=0.50)
        # Identify candidate table rows: rows with >= 3 horizontally separated segments
        candidate_segments_per_row: List[Tuple[int, List[LayoutWord]]] = []
        for idx, row in enumerate(rows):
            # Merge very close adjacent words (e.g. "Database", "Management") into cell segments
            segments: List[LayoutWord] = []
            for w in row:
                if not segments:
                    segments.append(w)
                    continue
                prev = segments[-1]
                gap = w.bbox[0] - prev.bbox[2]
                char_h = max(prev.bbox[3] - prev.bbox[1], w.bbox[3] - w.bbox[1], 10.0)
                if gap <= char_h * 1.15:
                    segments[-1] = LayoutWord(
                        text=f"{prev.text} {w.text}".strip(),
                        bbox=[
                            min(prev.bbox[0], w.bbox[0]),
                            min(prev.bbox[1], w.bbox[1]),
                            max(prev.bbox[2], w.bbox[2]),
                            max(prev.bbox[3], w.bbox[3]),
                        ],
                        norm_bbox=cls._norm_box(
                            [
                                min(prev.bbox[0], w.bbox[0]),
                                min(prev.bbox[1], w.bbox[1]),
                                max(prev.bbox[2], w.bbox[2]),
                                max(prev.bbox[3], w.bbox[3]),
                            ],
                            width,
                            height,
                        ),
                        confidence=min(prev.confidence, w.confidence),
                        page_number=page_number,
                    )
                else:
                    segments.append(w)
            if len(segments) >= 3:
                candidate_segments_per_row.append((idx, segments))

        if len(candidate_segments_per_row) < 2:
            return []

        # Group contiguous or nearly contiguous candidate rows into table regions
        table_groups: List[List[List[LayoutWord]]] = []
        cur_group: List[List[LayoutWord]] = [candidate_segments_per_row[0][1]]
        prev_row_idx = candidate_segments_per_row[0][0]
        for row_idx, segs in candidate_segments_per_row[1:]:
            if row_idx - prev_row_idx <= 2:
                cur_group.append(segs)
            else:
                if len(cur_group) >= 2:
                    table_groups.append(cur_group)
                cur_group = [segs]
            prev_row_idx = row_idx
        if len(cur_group) >= 2:
            table_groups.append(cur_group)

        tables: List[ExtractedTable] = []
        for t_idx, grp in enumerate(table_groups):
            # Cluster segment x-centers into column bins
            all_segs = [seg for row_segs in grp for seg in row_segs]
            x_centers = sorted((s.bbox[0] + s.bbox[2]) / 2.0 for s in all_segs)
            col_tol = max(width * 0.045, 22.0)
            col_centers: List[float] = []
            for xc in x_centers:
                if not col_centers or abs(xc - col_centers[-1]) > col_tol:
                    col_centers.append(xc)
                else:
                    col_centers[-1] = (col_centers[-1] + xc) / 2.0

            num_cols = len(col_centers)
            if num_cols < 3:
                continue

            grid_rows: List[List[str]] = []
            cells: List[TableCell] = []
            for r_i, row_segs in enumerate(grp):
                row_vals = [""] * num_cols
                for seg in row_segs:
                    xc = (seg.bbox[0] + seg.bbox[2]) / 2.0
                    c_i = min(range(num_cols), key=lambda i: abs(col_centers[i] - xc))
                    row_vals[c_i] = f"{row_vals[c_i]} {seg.text}".strip() if row_vals[c_i] else seg.text
                    cells.append(TableCell(
                        row=r_i,
                        col=c_i,
                        text=seg.text,
                        bbox=seg.bbox,
                        norm_bbox=seg.norm_bbox,
                        confidence=seg.confidence,
                    ))
                grid_rows.append(row_vals)

            tx0 = min(s.bbox[0] for s in all_segs)
            ty0 = min(s.bbox[1] for s in all_segs)
            tx1 = max(s.bbox[2] for s in all_segs)
            ty1 = max(s.bbox[3] for s in all_segs)
            headers = grid_rows[0] if grid_rows else []
            data_rows = grid_rows[1:] if len(grid_rows) > 1 else []

            tables.append(ExtractedTable(
                table_id=f"p{page_number}_t{t_idx}",
                page_number=page_number,
                bbox=[tx0, ty0, tx1, ty1],
                norm_bbox=cls._norm_box([tx0, ty0, tx1, ty1], width, height),
                headers=headers,
                rows=data_rows,
                cells=cells,
                num_rows=len(grid_rows),
                num_cols=num_cols,
                extraction_method="spatial_grid_clustering",
            ))
        return tables


# =============================================================================
# Hybrid Multi-Format Document Layout Engine
# =============================================================================

class HybridLayoutEngine:
    """
    Unified Document AI ingestion & layout engine supporting:
    - Native PDFs (PyMuPDF text blocks + `find_tables()` + coordinate bboxes)
    - Scanned / Raster PDFs (automatic high-DPI rendering + RapidOCR/EasyOCR)
    - Images (OpenCV non-destructive preprocessing + RapidOCR + EasyOCR fallback)
    - Office documents (.docx, .xlsx, .pptx) & plain text (.txt, .csv)
    """

    def __init__(self, primary_ocr: Optional[OCREngineAdapter] = None, fallback_ocr: Optional[OCREngineAdapter] = None):
        self.preprocessor = ImagePreprocessor()
        self.primary_ocr = primary_ocr or RapidOCRAdapter()
        self.fallback_ocr = fallback_ocr
        self._qr_detector = cv2.QRCodeDetector()

    def _get_fallback_ocr(self) -> Optional[OCREngineAdapter]:
        if self.fallback_ocr is None:
            try:
                self.fallback_ocr = EasyOCRAdapter(languages=["en"], gpu=False)
            except Exception as e:
                logger.warning("EasyOCR fallback initialization skipped: %s", e)
                return None
        return self.fallback_ocr

    def _detect_qr_and_visuals(self, img: np.ndarray, page_number: int) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        """Detect QR codes and non-destructive visual indicators (stamp/signature cues)."""
        qr_codes: List[Dict[str, Any]] = []
        h, w = img.shape[:2]

        def _decode_attempt(target_img: np.ndarray) -> List[Dict[str, Any]]:
            found: List[Dict[str, Any]] = []
            try:
                retval, decoded_info, points, _ = self._qr_detector.detectAndDecodeMulti(target_img)
                if retval and decoded_info:
                    for idx, val in enumerate(decoded_info):
                        if val:
                            pts = points[idx] if points is not None and idx < len(points) else None
                            bbox = [0.0, 0.0, 0.0, 0.0]
                            if pts is not None:
                                xs = [float(p[0]) for p in pts]
                                ys = [float(p[1]) for p in pts]
                                bbox = [min(xs), min(ys), max(xs), max(ys)]
                            found.append({
                                "data": val,
                                "page": page_number,
                                "bbox": bbox,
                                "norm_bbox": LayoutReconstructor._norm_box(bbox, w, h) if w and h else [0, 0, 0, 0],
                            })
            except Exception:
                pass
            if not found:
                try:
                    val, pts, _ = self._qr_detector.detectAndDecode(target_img)
                    if val:
                        bbox = [0.0, 0.0, 0.0, 0.0]
                        if pts is not None and len(pts) > 0:
                            xs = [float(p[0]) for p in pts[0]]
                            ys = [float(p[1]) for p in pts[0]]
                            bbox = [min(xs), min(ys), max(xs), max(ys)]
                        found.append({
                            "data": val,
                            "page": page_number,
                            "bbox": bbox,
                            "norm_bbox": LayoutReconstructor._norm_box(bbox, w, h) if w and h else [0, 0, 0, 0],
                        })
                except Exception:
                    pass
            return found

        qr_codes = _decode_attempt(img)
        if not qr_codes:
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if len(img.shape) == 3 else img
            _, otsu = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
            qr_codes = _decode_attempt(otsu)

        # Colored stamp hue heuristic (e.g. blue/purple/red ink in lower half)
        has_stamp_cue = False
        try:
            hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
            sat = hsv[:, :, 1]
            ink_mask = (sat > 70) & (hsv[:, :, 2] < 235)
            ink_ratio = float(np.mean(ink_mask[h // 2:, :]))
            has_stamp_cue = 0.002 < ink_ratio < 0.25
        except Exception:
            pass

        return qr_codes, {"has_qr": len(qr_codes) > 0, "has_colored_stamp_cue": has_stamp_cue}

    def _run_image_ocr(self, img: np.ndarray, page_number: int) -> Tuple[List[LayoutWord], str, Dict[str, Any], List[Dict[str, Any]], Dict[str, Any]]:
        """Preprocess image non-destructively and run OCR engine with fallback."""
        quality = self.preprocessor.compute_quality_score(img)
        qr_codes, visuals = self._detect_qr_and_visuals(img, page_number)

        prep_res = self.preprocessor.preprocess_for_ocr(img)
        ocr_img = prep_res.processed_image
        quality["preprocessing_steps"] = prep_res.steps_applied
        quality.update({k: v for k, v in prep_res.metadata.items() if k in ("deskew_angle", "perspective_corrected")})

        words: List[LayoutWord] = []
        engine_used = self.primary_ocr.name
        try:
            words = self.primary_ocr.detect_and_recognize(ocr_img, page_number=page_number)
        except Exception as e:
            logger.warning("Primary OCR failed on page %d (%s); falling back.", page_number, e)

        if not words:
            fb = self._get_fallback_ocr()
            if fb is not None:
                try:
                    words = fb.detect_and_recognize(ocr_img, page_number=page_number)
                    engine_used = fb.name
                except Exception as e2:
                    logger.warning("Fallback OCR failed on page %d: %s", page_number, e2)

        return words, engine_used, quality, qr_codes, visuals

    def process_image_array(self, img: np.ndarray, page_number: int = 1) -> PageLayout:
        words, engine_used, quality, qr_codes, visuals = self._run_image_ocr(img, page_number)
        prep_h, prep_w = img.shape[:2]
        if words:
            # Estimate target image dims from norm_bbox scaling if resized
            sample = words[0]
            if sample.norm_bbox[2] > 0:
                est_w = sample.bbox[2] / sample.norm_bbox[2]
                est_h = sample.bbox[3] / sample.norm_bbox[3] if sample.norm_bbox[3] > 0 else prep_h
                w, h = est_w, est_h
            else:
                w, h = float(prep_w), float(prep_h)
        else:
            w, h = float(prep_w), float(prep_h)

        blocks = LayoutReconstructor.reconstruct_reading_order(words, w, h, page_number=page_number)
        tables = LayoutReconstructor.reconstruct_tables_from_words(words, w, h, page_number=page_number)

        # Attach QR code blocks so visual inspector can ground them
        for idx, qr in enumerate(qr_codes):
            blocks.append(LayoutBlock(
                block_id=f"p{page_number}_qr{idx}",
                page_number=page_number,
                bbox=qr["bbox"],
                norm_bbox=qr["norm_bbox"],
                text=f"[QR] {qr['data']}",
                block_type="qr_code",
                reading_order=len(blocks),
                confidence=1.0,
            ))

        reading_text = "\n".join(b.text for b in blocks if b.block_type != "qr_code")
        return PageLayout(
            page_number=page_number,
            width=w,
            height=h,
            is_native_pdf=False,
            engine_used=engine_used,
            blocks=blocks,
            tables=tables,
            raw_text=reading_text,
            reading_order_text=reading_text,
            quality_metrics=quality,
            qr_codes=qr_codes,
            visual_indicators=visuals,
        )

    def _process_pdf(self, file_path: str) -> DocumentLayout:
        import fitz

        start = time.time()
        doc = fitz.open(file_path)
        pages: List[PageLayout] = []
        warnings: List[str] = []
        engines_used: List[str] = []

        try:
            for p_idx, page in enumerate(doc):
                p_num = p_idx + 1
                rect = page.rect
                pw, ph = float(rect.width), float(rect.height)
                native_text = page.get_text("text").strip()

                # Render light thumbnail/pixmap for QR detection even on native pages
                qr_codes: List[Dict[str, Any]] = []
                visuals: Dict[str, Any] = {}

                if len(native_text) >= 25:
                    # Native PDF layout extraction
                    words: List[LayoutWord] = []
                    dict_data = page.get_text("dict")
                    for blk in dict_data.get("blocks", []):
                        if blk.get("type") != 0:
                            continue
                        for line in blk.get("lines", []):
                            line_text_parts = []
                            lx0, ly0, lx1, ly1 = line["bbox"]
                            for span in line.get("spans", []):
                                st = span.get("text", "")
                                if st.strip():
                                    line_text_parts.append(st)
                            ltxt = " ".join(line_text_parts).strip()
                            if ltxt:
                                words.append(LayoutWord(
                                    text=ltxt,
                                    bbox=[float(lx0), float(ly0), float(lx1), float(ly1)],
                                    norm_bbox=LayoutReconstructor._norm_box([lx0, ly0, lx1, ly1], pw, ph),
                                    confidence=0.99,
                                    page_number=p_num,
                                ))

                    # Structured table extraction via PyMuPDF find_tables()
                    tables: List[ExtractedTable] = []
                    try:
                        tf = page.find_tables()
                        for t_idx, tab in enumerate(tf.tables):
                            extracted = tab.extract()
                            if not extracted:
                                continue
                            clean_rows = [
                                [str(cell).replace("\n", " ").strip() if cell is not None else "" for cell in row]
                                for row in extracted
                            ]
                            if not clean_rows:
                                continue
                            tbbox = list(tab.bbox)
                            headers = clean_rows[0]
                            data_rows = clean_rows[1:] if len(clean_rows) > 1 else []
                            t_cells: List[TableCell] = []
                            for r_i, r_vals in enumerate(clean_rows):
                                for c_i, c_val in enumerate(r_vals):
                                    t_cells.append(TableCell(
                                        row=r_i,
                                        col=c_i,
                                        text=c_val,
                                        bbox=tbbox,
                                        norm_bbox=LayoutReconstructor._norm_box(tbbox, pw, ph),
                                        confidence=0.98,
                                    ))
                            tables.append(ExtractedTable(
                                table_id=f"p{p_num}_t{t_idx}",
                                page_number=p_num,
                                bbox=tbbox,
                                norm_bbox=LayoutReconstructor._norm_box(tbbox, pw, ph),
                                headers=headers,
                                rows=data_rows,
                                cells=t_cells,
                                num_rows=len(clean_rows),
                                num_cols=max((len(r) for r in clean_rows), default=0),
                                extraction_method="pymupdf_find_tables",
                            ))
                    except Exception as e:
                        logger.debug("find_tables fallback on page %d: %s", p_num, e)

                    if not tables and words:
                        tables = LayoutReconstructor.reconstruct_tables_from_words(words, pw, ph, page_number=p_num)

                    # Quick 120-DPI render solely for QR/stamp cues
                    try:
                        pix = page.get_pixmap(dpi=120)
                        nparr = np.frombuffer(pix.tobytes("png"), np.uint8)
                        img_thumb = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                        if img_thumb is not None:
                            qr_codes, visuals = self._detect_qr_and_visuals(img_thumb, p_num)
                    except Exception:
                        pass

                    blocks = LayoutReconstructor.reconstruct_reading_order(words, pw, ph, page_number=p_num)
                    for idx, qr in enumerate(qr_codes):
                        blocks.append(LayoutBlock(
                            block_id=f"p{p_num}_qr{idx}",
                            page_number=p_num,
                            bbox=qr["bbox"],
                            norm_bbox=qr["norm_bbox"],
                            text=f"[QR] {qr['data']}",
                            block_type="qr_code",
                            reading_order=len(blocks),
                            confidence=1.0,
                        ))

                    reading_text = "\n".join(b.text for b in blocks if b.block_type != "qr_code")
                    if "pymupdf_native" not in engines_used:
                        engines_used.append("pymupdf_native")

                    pages.append(PageLayout(
                        page_number=p_num,
                        width=pw,
                        height=ph,
                        is_native_pdf=True,
                        engine_used="pymupdf_native",
                        blocks=blocks,
                        tables=tables,
                        raw_text=native_text,
                        reading_order_text=reading_text or native_text,
                        quality_metrics={"quality_score": 98.0, "type": "native_pdf"},
                        qr_codes=qr_codes,
                        visual_indicators=visuals,
                    ))
                else:
                    # Scanned / Raster PDF page -> render at 220 DPI and run visual layout OCR
                    pix = page.get_pixmap(dpi=220)
                    nparr = np.frombuffer(pix.tobytes("png"), np.uint8)
                    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                    if img is None:
                        warnings.append(f"Could not decode rendered PDF page {p_num}")
                        continue
                    page_layout = self.process_image_array(img, page_number=p_num)
                    if page_layout.engine_used not in engines_used:
                        engines_used.append(page_layout.engine_used)
                    pages.append(page_layout)
        finally:
            doc.close()

        return self._assemble_document(file_path, "application/pdf", pages, engines_used, start, warnings)

    def _process_docx(self, file_path: str) -> DocumentLayout:
        start = time.time()
        blocks: List[LayoutBlock] = []
        tables: List[ExtractedTable] = []
        lines: List[str] = []
        warnings: List[str] = []

        try:
            import docx
            doc = docx.Document(file_path)
            b_idx = 0
            for p in doc.paragraphs:
                txt = p.text.strip()
                if txt:
                    lines.append(txt)
                    blocks.append(LayoutBlock(
                        block_id=f"p1_b{b_idx}",
                        page_number=1,
                        bbox=[0, b_idx * 24, 600, (b_idx + 1) * 24],
                        norm_bbox=[0.0, min(0.99, b_idx * 0.03), 1.0, min(1.0, (b_idx + 1) * 0.03)],
                        text=txt,
                        block_type="paragraph",
                        reading_order=b_idx,
                        confidence=0.99,
                    ))
                    b_idx += 1

            for t_idx, tbl in enumerate(doc.tables):
                rows_str: List[List[str]] = []
                cells: List[TableCell] = []
                for r_i, row in enumerate(tbl.rows):
                    row_vals = [c.text.strip().replace("\n", " ") for c in row.cells]
                    rows_str.append(row_vals)
                    lines.append(" | ".join(v for v in row_vals if v))
                    for c_i, v in enumerate(row_vals):
                        cells.append(TableCell(row=r_i, col=c_i, text=v, bbox=[0, 0, 1, 1], norm_bbox=[0, 0, 1, 1]))
                if rows_str:
                    tables.append(ExtractedTable(
                        table_id=f"p1_t{t_idx}",
                        page_number=1,
                        bbox=[0, 0, 600, 800],
                        norm_bbox=[0.0, 0.0, 1.0, 1.0],
                        headers=rows_str[0],
                        rows=rows_str[1:] if len(rows_str) > 1 else [],
                        cells=cells,
                        num_rows=len(rows_str),
                        num_cols=max((len(r) for r in rows_str), default=0),
                        extraction_method="python_docx_table",
                    ))
        except Exception as e:
            # Fallback to direct OpenXML word/document.xml parsing (handles minimal DOCX archives)
            try:
                import zipfile
                import xml.etree.ElementTree as ET
                with zipfile.ZipFile(file_path, "r") as z:
                    if "word/document.xml" in z.namelist():
                        tree = ET.fromstring(z.read("word/document.xml"))
                        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
                        b_idx = 0
                        for p in tree.findall(".//w:p", ns):
                            texts = [node.text for node in p.findall(".//w:t", ns) if node.text]
                            txt = "".join(texts).strip()
                            if txt:
                                lines.append(txt)
                                blocks.append(LayoutBlock(
                                    block_id=f"p1_b{b_idx}",
                                    page_number=1,
                                    bbox=[0, b_idx * 24, 600, (b_idx + 1) * 24],
                                    norm_bbox=[0.0, min(0.99, b_idx * 0.03), 1.0, min(1.0, (b_idx + 1) * 0.03)],
                                    text=txt,
                                    block_type="paragraph",
                                    reading_order=b_idx,
                                    confidence=0.98,
                                ))
                                b_idx += 1
            except Exception as e_zip:
                warnings.append(f"DOCX parse error: {e}; XML fallback: {e_zip}")

        full_text = "\n".join(lines).strip()
        page = PageLayout(
            page_number=1,
            width=600.0,
            height=800.0,
            is_native_pdf=False,
            engine_used="python-docx",
            blocks=blocks,
            tables=tables,
            raw_text=full_text,
            reading_order_text=full_text,
            quality_metrics={"quality_score": 98.0, "type": "docx"},
        )
        return self._assemble_document(file_path, "docx", [page], ["python-docx"], start, warnings)

    def _process_spreadsheet_or_text(self, file_path: str, ext: str) -> DocumentLayout:
        start = time.time()
        lines: List[str] = []
        tables: List[ExtractedTable] = []
        warnings: List[str] = []
        engine = "native-text"

        if ext in (".xlsx", ".xls"):
            engine = "openpyxl"
            try:
                import openpyxl
                wb = openpyxl.load_workbook(file_path, data_only=True)
                for s_idx, sheetname in enumerate(wb.sheetnames):
                    sheet = wb[sheetname]
                    rows_str: List[List[str]] = []
                    for row in sheet.iter_rows(values_only=True):
                        vals = [str(c).strip() if c is not None else "" for c in row]
                        if any(vals):
                            rows_str.append(vals)
                            lines.append(" | ".join(v for v in vals if v))
                    if rows_str:
                        tables.append(ExtractedTable(
                            table_id=f"p1_t{s_idx}",
                            page_number=1,
                            bbox=[0, 0, 600, 800],
                            norm_bbox=[0.0, 0.0, 1.0, 1.0],
                            headers=rows_str[0],
                            rows=rows_str[1:] if len(rows_str) > 1 else [],
                            num_rows=len(rows_str),
                            num_cols=max((len(r) for r in rows_str), default=0),
                            extraction_method="openpyxl",
                        ))
            except Exception as e:
                warnings.append(f"Excel parse error: {e}")
        elif ext in (".pptx", ".ppt"):
            engine = "python-pptx"
            try:
                import pptx
                prs = pptx.Presentation(file_path)
                for idx, slide in enumerate(prs.slides):
                    lines.append(f"--- Slide {idx + 1} ---")
                    for shape in slide.shapes:
                        if shape.has_text_frame:
                            for p in shape.text_frame.paragraphs:
                                if p.text.strip():
                                    lines.append(p.text.strip())
                        elif shape.has_table:
                            for row in shape.table.rows:
                                lines.append(" | ".join(c.text.strip() for c in row.cells if c.text.strip()))
            except Exception as e:
                warnings.append(f"PPTX parse error: {e}")
        else:
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    lines = [l.rstrip("\n") for l in f]
            except UnicodeDecodeError:
                with open(file_path, "r", encoding="latin-1", errors="ignore") as f:
                    lines = [l.rstrip("\n") for l in f]

        full_text = "\n".join(lines).strip()
        blocks = [
            LayoutBlock(
                block_id=f"p1_b{i}",
                page_number=1,
                bbox=[0, i * 20, 600, (i + 1) * 20],
                norm_bbox=[0.0, min(0.99, i * 0.02), 1.0, min(1.0, (i + 1) * 0.02)],
                text=line,
                block_type="paragraph",
                reading_order=i,
                confidence=0.99,
            )
            for i, line in enumerate(full_text.splitlines()) if line.strip()
        ]
        page = PageLayout(
            page_number=1,
            width=600.0,
            height=800.0,
            is_native_pdf=False,
            engine_used=engine,
            blocks=blocks,
            tables=tables,
            raw_text=full_text,
            reading_order_text=full_text,
            quality_metrics={"quality_score": 96.0, "type": ext.lstrip(".")},
        )
        return self._assemble_document(file_path, ext.lstrip("."), [page], [engine], start, warnings)

    @staticmethod
    def _assemble_document(
        file_path: str,
        file_type: str,
        pages: List[PageLayout],
        engines_used: List[str],
        start_time: float,
        warnings: List[str],
    ) -> DocumentLayout:
        all_blocks = [b for p in pages for b in p.blocks]
        all_tables = [t for p in pages for t in p.tables]
        raw_texts = [p.raw_text for p in pages if p.raw_text]
        order_texts = [p.reading_order_text for p in pages if p.reading_order_text]
        confs = [b.confidence for b in all_blocks if b.block_type != "qr_code"]
        avg_conf = sum(confs) / len(confs) if confs else 0.0

        return DocumentLayout(
            file_path=file_path,
            file_type=file_type,
            page_count=len(pages),
            pages=pages,
            full_text="\n\n".join(raw_texts).strip(),
            reading_order_text="\n\n".join(order_texts).strip(),
            all_blocks=all_blocks,
            all_tables=all_tables,
            avg_confidence=avg_conf,
            engines_used=engines_used or ["unknown"],
            processing_time_ms=(time.time() - start_time) * 1000.0,
            warnings=warnings,
        )

    def process_file(self, file_path: str, mime_type: str = "") -> DocumentLayout:
        """Process any supported document file into a structured DocumentLayout."""
        if not os.path.exists(file_path):
            raise FileNotFoundError(f"Document file not found: {file_path}")

        ext = os.path.splitext(file_path)[1].lower()
        mime = (mime_type or "").lower()

        if mime == "application/pdf" or ext == ".pdf":
            return self._process_pdf(file_path)
        if ext in (".docx", ".doc") or "word" in mime or "officedocument.wordprocessingml" in mime:
            return self._process_docx(file_path)
        if ext in (".xlsx", ".xls", ".pptx", ".ppt", ".txt", ".csv") or "text/" in mime or "spreadsheet" in mime or "presentation" in mime:
            return self._process_spreadsheet_or_text(file_path, ext or ".txt")

        # Image path
        start = time.time()
        img = cv2.imread(file_path)
        if img is None:
            raise ValueError(f"Could not decode image file: {file_path}")
        page_layout = self.process_image_array(img, page_number=1)
        return self._assemble_document(
            file_path,
            mime or ext.lstrip(".") or "image",
            [page_layout],
            [page_layout.engine_used],
            start,
            [],
        )
