"""
CertiNexus AI — Embedding Service (384-dim Hybrid Local & Provider Embeddings)

Tracks embedding model identity & version, avoids mixing incompatible dimensions,
and supports re-embedding when the active embedding backend changes.
"""

from __future__ import annotations

import hashlib
import math
import os
import re
from typing import Dict, List, Tuple

import httpx

EMBEDDING_DIM = 384
_BGE_MODEL = None
_BGE_CHECKED = False


def get_active_embedding_model_name() -> str:
    if os.environ.get("OPENAI_API_KEY"):
        return "openai/text-embedding-3-small-384"
    if os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"):
        return "gemini/text-embedding-004-384"
    global _BGE_MODEL, _BGE_CHECKED
    if not _BGE_CHECKED:
        _BGE_CHECKED = True
        hf_cache_dir = os.path.join(os.path.expanduser("~"), ".cache", "huggingface", "hub", "models--BAAI--bge-small-en-v1.5")
        if os.path.isdir(hf_cache_dir):
            try:
                from sentence_transformers import SentenceTransformer

                _BGE_MODEL = SentenceTransformer("BAAI/bge-small-en-v1.5", local_files_only=True)
            except Exception:
                _BGE_MODEL = None
    if _BGE_MODEL is not None:
        return "BAAI/bge-small-en-v1.5"
    return "local-hash-ngram-384v1"


def _local_hash_embed_384(text: str) -> List[float]:
    """Deterministic 384-dim normalized word + char-trigram projection for offline hybrid RAG."""
    vec = [0.0] * EMBEDDING_DIM
    clean = (text or "").lower()
    words = re.findall(r"[a-z0-9_+#.]{2,}", clean)
    if not words:
        return vec

    for w in words:
        h = int.from_bytes(hashlib.blake2b(f"w:{w}".encode("utf-8"), digest_size=8).digest(), "little")
        idx = h % EMBEDDING_DIM
        sign = 1.0 if ((h >> 10) & 1) == 0 else -1.0
        vec[idx] += sign * 2.0

        padded = f"<{w}>"
        for i in range(max(0, len(padded) - 2)):
            tri = padded[i : i + 3]
            th = int.from_bytes(hashlib.blake2b(f"t:{tri}".encode("utf-8"), digest_size=8).digest(), "little")
            vec[th % EMBEDDING_DIM] += (1.0 if ((th >> 9) & 1) == 0 else -1.0) * 0.6

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 1e-9:
        vec = [round(v / norm, 6) for v in vec]
    return vec


async def generate_embeddings(texts: List[str]) -> Tuple[List[List[float]], str]:
    """Generate 384-dim embeddings for a batch of texts, returning (vectors, model_id)."""
    if not texts:
        return [], get_active_embedding_model_name()

    openai_key = os.environ.get("OPENAI_API_KEY")
    if openai_key:
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/embeddings",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json={
                        "model": "text-embedding-3-small",
                        "input": [t[:4000] for t in texts],
                        "dimensions": EMBEDDING_DIM,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json().get("data", [])
                    vecs = [item["embedding"][:EMBEDDING_DIM] for item in data]
                    if len(vecs) == len(texts):
                        return vecs, "openai/text-embedding-3-small-384"
        except Exception:
            pass

    gem_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if gem_key:
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                vecs: List[List[float]] = []
                for t in texts[:24]:
                    resp = await client.post(
                        f"https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key={gem_key}",
                        json={
                            "model": "models/text-embedding-004",
                            "content": {"parts": [{"text": t[:4000]}]},
                            "outputDimensionality": EMBEDDING_DIM,
                        },
                    )
                    if resp.status_code != 200:
                        vecs = []
                        break
                    emb = resp.json().get("embedding", {}).get("values", [])
                    if len(emb) < EMBEDDING_DIM:
                        vecs = []
                        break
                    vecs.append(emb[:EMBEDDING_DIM])
                if len(vecs) == len(texts):
                    return vecs, "gemini/text-embedding-004-384"
        except Exception:
            pass

    model_id = get_active_embedding_model_name()
    if model_id == "BAAI/bge-small-en-v1.5" and _BGE_MODEL is not None:
        try:
            embs = _BGE_MODEL.encode(texts, normalize_embeddings=True)
            return [[float(x) for x in row[:EMBEDDING_DIM]] for row in embs], model_id
        except Exception:
            pass

    return [_local_hash_embed_384(t) for t in texts], "local-hash-ngram-384v1"


def cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na <= 1e-9 or nb <= 1e-9:
        return 0.0
    return max(0.0, min(1.0, dot / (na * nb)))
