from __future__ import annotations

import importlib
import importlib.util
import shutil
import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.config import Settings
from app.models import SpeechResult


@dataclass
class AudioMetadata:
    duration_seconds: float
    sample_rate: int
    channels: int


class SpeechModelProvider:
    name = "base"

    def availability(self) -> tuple[bool, str]:
        raise NotImplementedError

    def analyze(self, audio_path: Path) -> dict[str, Any]:
        raise NotImplementedError


class Wav2VecBiLSTMProvider(SpeechModelProvider):
    name = "wav2vec2_bilstm"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def availability(self) -> tuple[bool, str]:
        if not self.settings.enable_real_speech_models:
            return False, "disabled"
        if not self.settings.wav2vec_bilstm_weights.exists():
            return False, "model_unavailable"
        if (
            importlib.util.find_spec("torch") is None
            or importlib.util.find_spec("transformers") is None
        ):
            return False, "dependencies_unavailable"
        return True, "available"

    def analyze(self, audio_path: Path) -> dict[str, Any]:
        # The legacy architecture is intentionally not duplicated here. When weights are supplied,
        # this adapter loads backend/app/ml/wav2vec_adapter.py (deployment extension point).
        module = importlib.import_module("app.ml.wav2vec_adapter")
        return module.analyze(audio_path, self.settings.wav2vec_bilstm_weights)


class WhisperProvider(SpeechModelProvider):
    name = "whisper"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def availability(self) -> tuple[bool, str]:
        if not self.settings.enable_real_speech_models:
            return False, "disabled"
        if importlib.util.find_spec("faster_whisper") is None:
            return False, "dependencies_unavailable"
        return True, "available"

    def analyze(self, audio_path: Path) -> dict[str, Any]:
        from faster_whisper import WhisperModel

        model = WhisperModel("base", device="cpu", compute_type="int8")
        segments, info = model.transcribe(str(audio_path), beam_size=5)
        return {
            "transcription": " ".join(segment.text.strip() for segment in segments).strip(),
            "language": info.language,
            "model_version": "faster-whisper/base",
        }


class MockSpeechProvider(SpeechModelProvider):
    name = "mock"

    def availability(self) -> tuple[bool, str]:
        return True, "mock"

    def analyze(self, audio_path: Path) -> dict[str, Any]:
        return {
            "transcription": "Демонстрационная транскрипция. Клиническая интерпретация не выполнялась.",
            "model_version": "mock/1.0",
        }


def inspect_wav(path: Path) -> AudioMetadata:
    with wave.open(str(path), "rb") as audio:
        frames = audio.getnframes()
        rate = audio.getframerate()
        return AudioMetadata(
            duration_seconds=frames / rate if rate else 0,
            sample_rate=rate,
            channels=audio.getnchannels(),
        )


def normalize_audio(source: Path, destination: Path) -> AudioMetadata:
    if source.suffix.lower() == ".wav":
        metadata = inspect_wav(source)
        if metadata.sample_rate == 16000 and metadata.channels == 1:
            shutil.copyfile(source, destination)
            return metadata
    command = [
        "ffmpeg",
        "-y",
        "-i",
        str(source),
        "-ac",
        "1",
        "-ar",
        "16000",
        "-f",
        "wav",
        str(destination),
    ]
    completed = subprocess.run(command, capture_output=True, timeout=60, check=False)
    if completed.returncode != 0:
        raise ValueError("Audio cannot be decoded or converted")
    return inspect_wav(destination)


def run_speech_pipeline(path: Path, settings: Settings) -> SpeechResult:
    providers: list[SpeechModelProvider] = [
        WhisperProvider(settings),
        Wav2VecBiLSTMProvider(settings),
    ]
    provider_status = {}
    transcription = None
    probabilities = None
    confidence = None
    versions = {}
    warnings: list[str] = []

    if settings.speech_mock_mode:
        providers[0] = MockSpeechProvider()
        warnings.append("Использован демонстрационный transcription provider.")

    for provider in providers:
        available, reason = provider.availability()
        provider_status[provider.name] = reason
        if not available:
            continue
        try:
            output = provider.analyze(path)
            versions[provider.name] = output.get("model_version", "configured")
            if provider.name in {"whisper", "mock"}:
                transcription = output.get("transcription")
            if provider.name == "wav2vec2_bilstm":
                probabilities = output.get("probabilities")
                confidence = output.get("confidence")
        except Exception:
            provider_status[provider.name] = "failed"

    if not transcription:
        warnings.append(
            "Транскрипция недоступна: Whisper не настроен или не смог обработать запись."
        )
    if probabilities is None:
        warnings.append("Wav2Vec2/BiLSTM веса недоступны; вероятности не рассчитывались.")

    status = "completed" if transcription and probabilities is not None else "inconclusive"
    return SpeechResult(
        transcription=transcription,
        detected_features=[],
        probabilities=probabilities,
        confidence=confidence,
        phoneme_scores=None,
        quality_warnings=warnings,
        model_version=versions,
        provider_status=provider_status,
        status=status,
    )
