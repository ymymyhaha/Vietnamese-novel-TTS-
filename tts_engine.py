"""Expressive Vietnamese storytelling TTS engine powered by local VieNeu-TTS (v3 Turbo)."""

import asyncio
import hashlib
import io
import re
import threading
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from vieneu import Vieneu


CACHE_DIR = Path(__file__).parent / ".cache" / "audio_vieneu"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

_tts_lock = threading.Lock()
_tts_instance: Any = None


def get_tts() -> Any:
    """Lazy-load and cache the local VieNeu-TTS v3 Turbo model."""
    global _tts_instance
    if _tts_instance is None:
        with _tts_lock:
            if _tts_instance is None:
                _tts_instance = Vieneu(mode="v3turbo")
    return _tts_instance


def get_voices() -> list[dict[str, Any]]:
    """Return preset voices from VieNeu, prioritizing storytelling voices first."""
    tts = get_tts()
    raw_voices = tts.list_preset_voices()  # list of (label, voice_id)

    story_keywords = ("kể chuyện", "đọc truyện")
    story_voices: list[dict[str, Any]] = []
    other_voices: list[dict[str, Any]] = []

    for label, voice_id in raw_voices:
        clean_label = label.replace("⭐ ", "")
        is_story = any(kw in clean_label.lower() for kw in story_keywords)
        item = {
            "id": voice_id,
            "label": clean_label,
            "is_story": is_story,
            "temperature": 0.78 if is_story else 0.7,
            "pause_ms": 600 if is_story else 450,
        }
        if is_story:
            story_voices.append(item)
        else:
            other_voices.append(item)

    return story_voices + other_voices


def normalize_vietnamese_for_tts(text: str) -> str:
    """Normalize punctuation and symbols so VieNeu-TTS reads smoothly and naturally."""
    cleaned = text.strip()
    cleaned = re.sub(r"^[\*\-=~_]{2,}$", "", cleaned)
    cleaned = re.sub(r"^[\-–—]+\s*", "", cleaned)
    cleaned = cleaned.replace("[", "").replace("]", "")
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned


def _infer_wav_array(text: str, voice: str, temperature: float) -> tuple[np.ndarray, int]:
    """Thread-safe synchronous VieNeu inference returning (float32_wav, sample_rate)."""
    tts = get_tts()
    with _tts_lock:
        wav = tts.infer(
            text=text,
            voice=voice,
            temperature=temperature,
            silence_p=0.18,
            crossfade_p=0.04,
            max_chars=256,
        )
        sr = tts.sample_rate
    return np.asarray(wav, dtype=np.float32), sr


def _array_to_wav_bytes(wav: np.ndarray, sr: int) -> bytes:
    """Encode a float32 waveform into 16-bit PCM WAV bytes in memory."""
    buf = io.BytesIO()
    sf.write(buf, wav, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


async def synthesize_chunk(
    text: str,
    voice: str = "Ngọc Linh",
    temperature: float = 0.78,
    is_heading: bool = False,
) -> bytes:
    """Synthesize a single chunk to WAV bytes using local VieNeu-TTS with disk cache."""
    normalized = normalize_vietnamese_for_tts(text)
    if not normalized:
        return b""

    eff_temp = max(0.3, min(1.2, temperature - 0.1 if is_heading else temperature))
    cache_key = hashlib.sha256(
        f"v3turbo|{voice}|{eff_temp:.2f}|{normalized}".encode("utf-8")
    ).hexdigest()
    cache_path = CACHE_DIR / f"{cache_key}.wav"

    if cache_path.exists() and cache_path.stat().st_size > 44:
        return cache_path.read_bytes()

    wav, sr = await asyncio.to_thread(_infer_wav_array, normalized, voice, eff_temp)
    wav_bytes = _array_to_wav_bytes(wav, sr)
    if len(wav_bytes) > 44:
        cache_path.write_bytes(wav_bytes)
    return wav_bytes


async def synthesize_many(
    items: list[dict[str, Any]],
    voice: str = "Ngọc Linh",
    temperature: float = 0.78,
    pause_ms: int = 600,
) -> bytes:
    """Synthesize multiple chunks and join them with natural paragraph pauses into one WAV."""
    all_parts: list[np.ndarray] = []
    sr = 48000

    for item in items:
        normalized = normalize_vietnamese_for_tts(item["text"])
        if not normalized:
            continue
        is_heading = bool(item.get("is_heading", False))
        eff_temp = max(0.3, min(1.2, temperature - 0.1 if is_heading else temperature))

        wav, sr = await asyncio.to_thread(_infer_wav_array, normalized, voice, eff_temp)
        if wav.size > 0:
            all_parts.append(wav)
            gap_samples = int(sr * max(100, pause_ms) / 1000)
            all_parts.append(np.zeros(gap_samples, dtype=np.float32))

    if not all_parts:
        return b""

    combined = np.concatenate(all_parts)
    return _array_to_wav_bytes(combined, sr)
