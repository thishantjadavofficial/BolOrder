"""Wispr Flow API client for multilingual Indian voice transcription."""

from __future__ import annotations

from typing import Any
import httpx

from ..config import settings


async def transcribe_audio(
    audio_base64: str,
    dictionary_context: list[str] | None = None,
    language_hints: list[str] | None = None,
) -> dict[str, Any]:
    """Send 16kHz 16-bit mono PCM WAV (base64) + shop glossary to Wispr Flow."""
    if not settings.wispr_api_key:
        return {
            "key_missing": True,
            "missing_keys": ["WISPR_API_KEY"],
            "message": "Wispr Flow API key not set — add WISPR_API_KEY in .env to enable live transcription",
            "transcript": "",
        }

    cleaned_b64 = audio_base64.split(",", 1)[-1].strip()
    if not cleaned_b64:
        return {
            "key_missing": False,
            "error": "Empty audio payload",
            "transcript": "",
        }

    payload: dict[str, Any] = {
        "audio": cleaned_b64,
        "language": language_hints or ["en", "hi", "gu"],
        "context": {
            "app": {"type": "other"},
            "dictionary_context": (dictionary_context or [])[:100],
        },
    }

    headers = {
        "Authorization": f"Bearer {settings.wispr_api_key}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                settings.wispr_api_url, json=payload, headers=headers
            )

        if resp.status_code >= 400:
            detail = resp.text[:300]
            return {
                "key_missing": False,
                "error": f"Wispr Flow API returned HTTP {resp.status_code}: {detail}",
                "transcript": "",
            }

        data = resp.json()
        transcript = (
            data.get("text")
            or data.get("transcript")
            or (data.get("data") or {}).get("text")
            or ""
        )
        return {
            "key_missing": False,
            "transcript": str(transcript).strip(),
            "detected_languages": data.get("detected_languages") or data.get("languages") or [],
            "raw_status": data.get("status", "ok"),
        }
    except httpx.RequestError as exc:
        return {
            "key_missing": False,
            "error": f"Network error reaching Wispr Flow API: {exc}",
            "transcript": "",
        }
