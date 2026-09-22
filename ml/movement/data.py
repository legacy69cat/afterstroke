"""IRDS upper-limb data. All sessions of a person stay in one split."""

import hashlib
import io
import re
import zipfile
from collections import Counter

import numpy as np

LABELS = [
    "elbow_flexion_left",
    "elbow_flexion_right",
    "shoulder_flexion_left",
    "shoulder_flexion_right",
    "shoulder_abduction_left",
    "shoulder_abduction_right",
    "shoulder_forward_elevation",
]
LABELS_RU = [
    "Сгибание левого локтя",
    "Сгибание правого локтя",
    "Подъём левой руки перед собой",
    "Подъём правой руки перед собой",
    "Отведение левой руки",
    "Отведение правой руки",
    "Подъём обеих рук",
]
# Official readme column order, not the different order in the paper's illustration.
JOINTS = [0, 1, 2, 4, 5, 6, 8, 9, 10, 20]
FRAMES = 64
SCHEMA = "kinect-v2-25x3-metres-v1"
PREPROCESS_VERSION = "irds-upper-body-centered-width64-v1"
PATTERN = re.compile(r"^(\d+)_(\d+)_(\d+)_(\d+)_(\d+)_(.+)\.(txt|csv)$", re.IGNORECASE)


def preprocess(raw: np.ndarray) -> np.ndarray:
    """Normalize one already-segmented repetition; no fitting on test subjects."""
    raw = np.asarray(raw, dtype=np.float32)
    if raw.ndim == 2 and raw.shape[1] == 75:
        raw = raw.reshape(-1, 25, 3)
    if raw.ndim != 3 or raw.shape[1:] != (25, 3) or not 13 <= len(raw) <= 3600:
        raise ValueError("Expected 13..3600 Kinect frames with shape [T,25,3]")
    if not np.isfinite(raw).all():
        raise ValueError("Nonfinite joint coordinates")
    widths = np.linalg.norm(raw[:, 4] - raw[:, 8], axis=1)
    if (widths < 0.05).any() or (widths > 1.0).any():
        raise ValueError("Invalid shoulder geometry or missing joints")
    centered = (raw[:, JOINTS] - raw[:, 20:21]) / np.median(widths)
    if np.abs(centered).max() > 8:
        raise ValueError("Out-of-range normalized coordinates")
    flattened = centered.reshape(len(raw), -1)
    old_t = np.linspace(0, 1, len(raw))
    new_t = np.linspace(0, 1, FRAMES)
    positions = np.stack(
        [np.interp(new_t, old_t, col) for col in flattened.T], axis=1
    ).astype(np.float32)
    # Differences per normalized phase, NOT physical velocity/ROM measurements.
    differences = np.diff(positions, axis=0, prepend=positions[:1])
    return np.concatenate([positions, differences], axis=1).T.copy()


def statistical_features(x: np.ndarray) -> np.ndarray:
    """Reference classifier; no subject ID, duration, correctness or posture features."""
    return np.concatenate(
        [
            x.mean(2),
            x.std(2),
            x.min(2),
            x.max(2),
            np.quantile(x, 0.25, axis=2),
            np.quantile(x, 0.75, axis=2),
        ],
        axis=1,
    ).astype(np.float32)


def subject_split(subjects: list[int], seed: int = 42) -> dict[str, list[int]]:
    """Fixed cohort-stratified person split; never search splits using model scores."""
    rng = np.random.default_rng(seed)
    result = {"train": [], "validation": [], "test": []}
    for cohort in (1, 2, 3):
        ids = sorted(s for s in set(subjects) if s // 100 == cohort)
        if len(ids) < 5:
            raise ValueError("Insufficient subjects in a cohort")
        ids = rng.permutation(ids).tolist()
        count = max(1, round(len(ids) * 0.2))
        result["validation"].extend(ids[:count])
        result["test"].extend(ids[count : count * 2])
        result["train"].extend(ids[count * 2 :])
    for ids in result.values():
        ids.sort()
    if {subject for ids in result.values() for subject in ids} != set(subjects):
        raise ValueError("Unrecognized subject cohort")
    return result


def load_archive(path):
    x, y, samples = [], [], []
    exclusions = Counter()
    rejected = []
    seen = set()
    with zipfile.ZipFile(path) as archive:
        names = sorted(
            name
            for name in archive.namelist()
            if "/simplified/" in "/" + name.lower() and not name.endswith("/")
        )
        if not names:
            raise ValueError("Official Simplified folder not found")
        for name in names:
            match = PATTERN.match(name.rsplit("/", 1)[-1])
            if not match:
                exclusions["non_sample_file"] += 1
                continue
            subject, date, label, repetition, correctness = map(int, match.groups()[:5])
            reason = (
                "subject_217_partial_recording"
                if subject == 217
                else "unassignable_correctness_3"
                if correctness == 3
                else "outside_upper_limb_scope"
                if label not in range(len(LABELS))
                else "unknown_correctness"
                if correctness not in (1, 2)
                else None
            )
            if reason:
                exclusions[reason] += 1
                continue
            try:
                raw = np.loadtxt(io.BytesIO(archive.read(name)), delimiter=",")
                fingerprint = hashlib.sha256(raw.tobytes()).hexdigest()
                if fingerprint in seen:
                    exclusions["exact_duplicate_sequence"] += 1
                    continue
                features = preprocess(raw)
                seen.add(fingerprint)
            except ValueError as error:
                exclusions["invalid_geometry_or_format"] += 1
                rejected.append({"file": name, "reason": str(error)})
                continue
            x.append(features)
            y.append(label)
            samples.append(
                {
                    "file": name,
                    "subject": subject,
                    "session": date,
                    "label": label,
                    "repetition": repetition,
                    "correctness": correctness,
                    "position": match.group(6),
                    "frames": len(raw),
                    "sha256": fingerprint,
                }
            )
    if not x:
        raise ValueError(f"No valid samples: {dict(exclusions)}; {rejected[:3]}")
    audit = {
        "files_scanned": len(names),
        "included": len(x),
        "exclusions": dict(exclusions),
        "rejected": rejected,
    }
    return np.stack(x), np.array(y, dtype=np.int64), samples, audit
