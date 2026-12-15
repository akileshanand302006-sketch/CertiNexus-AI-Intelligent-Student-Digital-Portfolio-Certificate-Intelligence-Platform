"""
CertiNexus AI — Multi-LLM Provider Gateway & Streaming Adapters

Supports configurable OpenAI, Google Gemini, Anthropic Claude, Groq, Ollama (local),
and CertiNexus Local Portfolio Intelligence (`certinexus-rag-v2`).
Secrets are read strictly from backend environment variables and NEVER returned to clients.
"""

from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any, AsyncGenerator, Dict, List, Optional

import httpx

DEFAULT_PROVIDER = "certinexus"
DEFAULT_MODEL = "certinexus-rag-v2"


def _provider_keys_status() -> Dict[str, bool]:
    return {
        "certinexus": True,
        "openai": bool(os.environ.get("OPENAI_API_KEY")),
        "gemini": bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")),
        "anthropic": bool(os.environ.get("ANTHROPIC_API_KEY")),
        "groq": bool(os.environ.get("GROQ_API_KEY")),
        "ollama": False,  # dynamically probed when requested
    }


async def probe_ollama_models() -> List[str]:
    base = (os.environ.get("OLLAMA_BASE_URL") or "http://localhost:11434").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=0.45) as client:
            r = await client.get(f"{base}/api/tags")
            if r.status_code == 200:
                models = r.json().get("models", [])
                return [m.get("name") for m in models if m.get("name")]
    except Exception:
        pass
    return []


async def get_model_catalog(include_ollama_probe: bool = True) -> Dict[str, Any]:
    """Return provider availability & model metadata without leaking credentials."""
    keys = _provider_keys_status()
    ollama_models = await probe_ollama_models() if include_ollama_probe else []
    if ollama_models:
        keys["ollama"] = True

    catalog: List[Dict[str, Any]] = [
        {
            "id": "certinexus:certinexus-rag-v2",
            "provider": "certinexus",
            "provider_label": "CertiNexus Built-in",
            "model": "certinexus-rag-v2",
            "name": "CertiNexus Portfolio Copilot v2",
            "category": "Built-in Portfolio AI",
            "context_window": 32768,
            "supports_streaming": True,
            "supports_tools": True,
            "supports_vision": True,
            "available": True,
            "is_local": True,
            "reason": "Always online — runs 100% inside CertiNexus backend with hybrid RAG & student tools.",
        },
        {
            "id": "openai:gpt-4o-mini",
            "provider": "openai",
            "provider_label": "OpenAI",
            "model": "gpt-4o-mini",
            "name": "GPT-4o Mini",
            "category": "Fast",
            "context_window": 128000,
            "supports_streaming": True,
            "supports_tools": True,
            "supports_vision": True,
            "available": keys["openai"],
            "is_local": False,
            "reason": "Configured" if keys["openai"] else "Set OPENAI_API_KEY in backend environment to enable.",
        },
        {
            "id": "openai:gpt-4o",
            "provider": "openai",
            "provider_label": "OpenAI",
            "model": "gpt-4o",
            "name": "GPT-4o",
            "category": "Advanced reasoning",
            "context_window": 128000,
            "supports_streaming": True,
            "supports_tools": True,
            "supports_vision": True,
            "available": keys["openai"],
            "is_local": False,
            "reason": "Configured" if keys["openai"] else "Set OPENAI_API_KEY in backend environment to enable.",
        },
        {
            "id": "gemini:gemini-2.5-flash",
            "provider": "gemini",
            "provider_label": "Google Gemini",
            "model": "gemini-2.5-flash",
            "name": "Gemini 2.5 Flash",
            "category": "Balanced",
            "context_window": 1000000,
            "supports_streaming": True,
            "supports_tools": True,
            "supports_vision": True,
            "available": keys["gemini"],
            "is_local": False,
            "reason": "Configured" if keys["gemini"] else "Set GEMINI_API_KEY in backend environment to enable.",
        },
        {
            "id": "gemini:gemini-2.5-pro",
            "provider": "gemini",
            "provider_label": "Google Gemini",
            "model": "gemini-2.5-pro",
            "name": "Gemini 2.5 Pro",
            "category": "Advanced reasoning",
            "context_window": 1000000,
            "supports_streaming": True,
            "supports_tools": True,
            "supports_vision": True,
            "available": keys["gemini"],
            "is_local": False,
            "reason": "Configured" if keys["gemini"] else "Set GEMINI_API_KEY in backend environment to enable.",
        },
        {
            "id": "anthropic:claude-sonnet-4-20250514",
            "provider": "anthropic",
            "provider_label": "Anthropic",
            "model": "claude-sonnet-4-20250514",
            "name": "Claude Sonnet 4",
            "category": "Advanced reasoning",
            "context_window": 200000,
            "supports_streaming": True,
            "supports_tools": True,
            "supports_vision": True,
            "available": keys["anthropic"],
            "is_local": False,
            "reason": "Configured" if keys["anthropic"] else "Set ANTHROPIC_API_KEY in backend environment to enable.",
        },
        {
            "id": "groq:llama-3.3-70b-versatile",
            "provider": "groq",
            "provider_label": "Groq",
            "model": "llama-3.3-70b-versatile",
            "name": "Llama 3.3 70B (Groq)",
            "category": "Fast",
            "context_window": 128000,
            "supports_streaming": True,
            "supports_tools": True,
            "supports_vision": False,
            "available": keys["groq"],
            "is_local": False,
            "reason": "Configured" if keys["groq"] else "Set GROQ_API_KEY in backend environment to enable.",
        },
    ]

    if ollama_models:
        for om in ollama_models[:6]:
            catalog.append({
                "id": f"ollama:{om}",
                "provider": "ollama",
                "provider_label": "Ollama (Local)",
                "model": om,
                "name": f"Ollama • {om}",
                "category": "Local model",
                "context_window": 32768,
                "supports_streaming": True,
                "supports_tools": False,
                "supports_vision": False,
                "available": True,
                "is_local": True,
                "reason": "Local Ollama daemon detected.",
            })
    else:
        catalog.append({
            "id": "ollama:llama3.2",
            "provider": "ollama",
            "provider_label": "Ollama (Local)",
            "model": "llama3.2",
            "name": "Ollama • Llama 3.2",
            "category": "Local model",
            "context_window": 32768,
            "supports_streaming": True,
            "supports_tools": False,
            "supports_vision": False,
            "available": False,
            "is_local": True,
            "reason": "Run Ollama locally on port 11434 to enable.",
        })

    return {"providers": keys, "models": catalog}


async def _stream_openai_compatible(
    url: str,
    api_key: str,
    model: str,
    messages: List[Dict[str, str]],
    temperature: float,
    max_tokens: int,
) -> AsyncGenerator[Dict[str, Any], None]:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    body: Dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": max(0.0, min(1.5, float(temperature))),
        "max_tokens": max(128, min(4096, int(max_tokens))),
        "stream": True,
    }
    if "openai.com" in url:
        body["stream_options"] = {"include_usage": True}

    async with httpx.AsyncClient(timeout=45.0) as client:
        async with client.stream("POST", url, headers=headers, json=body) as resp:
            if resp.status_code != 200:
                raw = await resp.aread()
                raise RuntimeError(f"Provider returned HTTP {resp.status_code}: {raw.decode('utf-8', 'ignore')[:180]}")
            async for line in resp.aiter_lines():
                if not line or not line.startswith("data:"):
                    continue
                payload_str = line[5:].strip()
                if payload_str == "[DONE]":
                    break
                try:
                    data = json.loads(payload_str)
                except Exception:
                    continue
                choices = data.get("choices") or []
                if choices:
                    delta = (choices[0].get("delta") or {}).get("content")
                    if delta:
                        yield {"type": "text_delta", "delta": delta}
                if data.get("usage"):
                    u = data["usage"]
                    yield {
                        "type": "usage",
                        "usage": {
                            "input_tokens": int(u.get("prompt_tokens", 0)),
                            "output_tokens": int(u.get("completion_tokens", 0)),
                            "total_tokens": int(u.get("total_tokens", 0)),
                        },
                    }


async def _stream_anthropic(
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    temperature: float,
    max_tokens: int,
) -> AsyncGenerator[Dict[str, Any], None]:
    headers = {
        "x-api-key": api_key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    }
    filtered = [{"role": m["role"], "content": m["content"]} for m in messages if m["role"] in ("user", "assistant")]
    body = {
        "model": model,
        "system": system_prompt,
        "messages": filtered,
        "temperature": max(0.0, min(1.0, float(temperature))),
        "max_tokens": max(128, min(4096, int(max_tokens))),
        "stream": True,
    }
    in_tok = 0
    out_tok = 0
    async with httpx.AsyncClient(timeout=45.0) as client:
        async with client.stream("POST", "https://api.anthropic.com/v1/messages", headers=headers, json=body) as resp:
            if resp.status_code != 200:
                raw = await resp.aread()
                raise RuntimeError(f"Anthropic HTTP {resp.status_code}: {raw.decode('utf-8', 'ignore')[:180]}")
            async for line in resp.aiter_lines():
                if not line or not line.startswith("data:"):
                    continue
                try:
                    data = json.loads(line[5:].strip())
                except Exception:
                    continue
                ev_type = data.get("type")
                if ev_type == "content_block_delta":
                    txt = (data.get("delta") or {}).get("text")
                    if txt:
                        yield {"type": "text_delta", "delta": txt}
                elif ev_type == "message_start":
                    u = (data.get("message") or {}).get("usage") or {}
                    in_tok = int(u.get("input_tokens", 0))
                elif ev_type == "message_delta":
                    u = data.get("usage") or {}
                    out_tok = int(u.get("output_tokens", 0))
    if in_tok or out_tok:
        yield {"type": "usage", "usage": {"input_tokens": in_tok, "output_tokens": out_tok, "total_tokens": in_tok + out_tok}}


async def _stream_gemini(
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    temperature: float,
    max_tokens: int,
) -> AsyncGenerator[Dict[str, Any], None]:
    contents = [
        {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
        for m in messages
        if m["role"] in ("user", "assistant")
    ]
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse&key={api_key}"
    body = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {
            "temperature": max(0.0, min(1.5, float(temperature))),
            "maxOutputTokens": max(128, min(4096, int(max_tokens))),
        },
    }
    async with httpx.AsyncClient(timeout=45.0) as client:
        async with client.stream("POST", url, json=body) as resp:
            if resp.status_code != 200:
                raw = await resp.aread()
                raise RuntimeError(f"Gemini HTTP {resp.status_code}: {raw.decode('utf-8', 'ignore')[:180]}")
            async for line in resp.aiter_lines():
                if not line or not line.startswith("data:"):
                    continue
                try:
                    data = json.loads(line[5:].strip())
                except Exception:
                    continue
                for cand in data.get("candidates") or []:
                    parts = (cand.get("content") or {}).get("parts") or []
                    for p in parts:
                        if p.get("text"):
                            yield {"type": "text_delta", "delta": p["text"]}
                if data.get("usageMetadata"):
                    um = data["usageMetadata"]
                    yield {
                        "type": "usage",
                        "usage": {
                            "input_tokens": int(um.get("promptTokenCount", 0)),
                            "output_tokens": int(um.get("candidatesTokenCount", 0)),
                            "total_tokens": int(um.get("totalTokenCount", 0)),
                        },
                    }


async def _stream_ollama(
    model: str,
    messages: List[Dict[str, str]],
    temperature: float,
) -> AsyncGenerator[Dict[str, Any], None]:
    base = (os.environ.get("OLLAMA_BASE_URL") or "http://localhost:11434").rstrip("/")
    body = {
        "model": model,
        "messages": messages,
        "stream": True,
        "options": {"temperature": float(temperature)},
    }
    async with httpx.AsyncClient(timeout=60.0) as client:
        async with client.stream("POST", f"{base}/api/chat", json=body) as resp:
            if resp.status_code != 200:
                raise RuntimeError(f"Ollama HTTP {resp.status_code}")
            async for line in resp.aiter_lines():
                if not line:
                    continue
                try:
                    data = json.loads(line)
                except Exception:
                    continue
                msg = (data.get("message") or {}).get("content")
                if msg:
                    yield {"type": "text_delta", "delta": msg}
                if data.get("done"):
                    yield {
                        "type": "usage",
                        "usage": {
                            "input_tokens": int(data.get("prompt_eval_count", 0)),
                            "output_tokens": int(data.get("eval_count", 0)),
                            "total_tokens": int(data.get("prompt_eval_count", 0)) + int(data.get("eval_count", 0)),
                        },
                    }
                    break


async def stream_external_llm(
    provider: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    temperature: float = 0.35,
    max_tokens: int = 1500,
) -> AsyncGenerator[Dict[str, Any], None]:
    """Dispatch real token streaming to a configured external/local LLM provider."""
    full_messages = [{"role": "system", "content": system_prompt}, *messages]

    if provider == "openai":
        key = os.environ.get("OPENAI_API_KEY")
        if not key:
            raise RuntimeError("OPENAI_API_KEY is not configured.")
        async for ev in _stream_openai_compatible(
            "https://api.openai.com/v1/chat/completions", key, model, full_messages, temperature, max_tokens
        ):
            yield ev
    elif provider == "groq":
        key = os.environ.get("GROQ_API_KEY")
        if not key:
            raise RuntimeError("GROQ_API_KEY is not configured.")
        async for ev in _stream_openai_compatible(
            "https://api.groq.com/openai/v1/chat/completions", key, model, full_messages, temperature, max_tokens
        ):
            yield ev
    elif provider == "anthropic":
        key = os.environ.get("ANTHROPIC_API_KEY")
        if not key:
            raise RuntimeError("ANTHROPIC_API_KEY is not configured.")
        async for ev in _stream_anthropic(key, model, system_prompt, messages, temperature, max_tokens):
            yield ev
    elif provider == "gemini":
        key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        if not key:
            raise RuntimeError("GEMINI_API_KEY is not configured.")
        async for ev in _stream_gemini(key, model, system_prompt, messages, temperature, max_tokens):
            yield ev
    elif provider == "ollama":
        async for ev in _stream_ollama(model, full_messages, temperature):
            yield ev
    else:
        raise RuntimeError(f"Unsupported external provider: {provider}")


async def stream_text_chunks(text: str, delay_s: float = 0.012) -> AsyncGenerator[str, None]:
    """Stream deterministic local text progressively in natural word groups."""
    tokens = text.split(" ")
    step = 4
    for i in range(0, len(tokens), step):
        chunk = " ".join(tokens[i : i + step])
        if i + step < len(tokens):
            chunk += " "
        yield chunk
        if delay_s > 0:
            await asyncio.sleep(delay_s)
