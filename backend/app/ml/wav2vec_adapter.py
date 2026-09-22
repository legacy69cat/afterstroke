from pathlib import Path


def analyze(audio_path: Path, weights_path: Path) -> dict:
    raise RuntimeError(
        "Wav2Vec2/BiLSTM adapter is configured but not packaged. "
        "Copy the validated legacy architecture and checkpoint loader here after weights are supplied."
    )
