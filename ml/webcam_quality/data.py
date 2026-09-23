"""Webcam-pose preprocessing and subject-disjoint data loading."""

from __future__ import annotations

from collections import Counter
from pathlib import Path

import numpy as np

FRAMES = 64
LANDMARKS = (11, 12, 13, 14, 15, 16, 23, 24)
SCHEMA = "mediapipe-pose-33-image-normalized-v1"
PREPROCESS_VERSION = "shoulder-centered-width64-positions-and-deltas-v1"


def preprocess(points: np.ndarray) -> np.ndarray:
    """Return fixed-length normalized pose sequence, rejecting poor capture."""
    points = np.asarray(points, dtype=np.float32)
    if points.ndim != 3 or points.shape[1:] != (33, 4) or not 12 <= len(points) <= 3600:
        raise ValueError(
            "Expected 12..3600 frames of 33 MediaPipe x/y/z/visibility landmarks"
        )
    upper = points[:, LANDMARKS, :3]
    visibility = points[:, LANDMARKS, 3]
    shoulder_width = np.linalg.norm(points[:, 11, :2] - points[:, 12, :2], axis=1)
    if not np.isfinite(points).all() or np.median(shoulder_width) < 0.04:
        raise ValueError("Invalid or too-small shoulder geometry")
    if float((visibility >= 0.45).mean()) < 0.8:
        raise ValueError("Insufficient upper-body landmark visibility")
    center = (points[:, 11:12, :3] + points[:, 12:13, :3]) / 2
    normalized = (upper - center) / np.median(shoulder_width)
    old_t = np.linspace(0, 1, len(points))
    new_t = np.linspace(0, 1, FRAMES)
    flat = normalized.reshape(len(points), -1)
    positions = np.stack([np.interp(new_t, old_t, col) for col in flat.T], axis=0)
    deltas = np.diff(positions, axis=1, prepend=positions[:, :1])
    return np.concatenate((positions, deltas), axis=0).astype(np.float32)


def subject_split(subjects: list[int], seed: int = 42) -> dict[str, list[int]]:
    """A fixed disjoint split; do not select a split using held-out scores."""
    unique = sorted(set(subjects))
    if len(unique) < 5:
        raise ValueError(
            "At least five distinct people are required for a subject-disjoint split"
        )
    rng = np.random.default_rng(seed)
    shuffled = rng.permutation(unique).tolist()
    return {
        "test": sorted(shuffled[:1]),
        "validation": sorted(shuffled[1:2]),
        "train": sorted(shuffled[2:]),
    }


def load_extracted(path: Path) -> tuple[np.ndarray, np.ndarray, list[dict], dict]:
    archive = np.load(path, allow_pickle=True)
    raw, labels = archive["poses"], archive["labels"].astype(np.int64)
    metadata = archive["metadata"].tolist()
    accepted, targets, samples, excluded = [], [], [], Counter()
    for points, label, record in zip(raw, labels, metadata, strict=True):
        try:
            accepted.append(preprocess(points))
        except ValueError as error:
            excluded[str(error)] += 1
            continue
        targets.append(int(label))
        samples.append(dict(record))
    if not accepted:
        raise ValueError("No pose sequences survived preprocessing")
    return (
        np.stack(accepted),
        np.asarray(targets),
        samples,
        {"included": len(accepted), "excluded": dict(excluded)},
    )
