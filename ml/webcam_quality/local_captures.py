"""Create a research-only training archive from explicitly exported local captures.

The source captures are never discovered automatically. Each JSON must be selected
and exported by a person. This importer is local-only and creates no health labels.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .data import SCHEMA

LABELS = {"partial_attempt": 0, "complete_cycle": 1}
EXERCISES = {"arm-forward": 1, "arm-side": 2, "elbow": 3}


def capture_to_sample(capture: dict) -> tuple[np.ndarray, int, dict]:
    """Validate an explicit export and return one non-medical ML sample."""
    annotation = capture.get("annotation") or {}
    exercise = capture.get("exercise_id")
    if capture.get("consent_to_local_keypoints") is not True:
        raise ValueError("Capture lacks explicit local-keypoint consent")
    if annotation.get("dataset_status") != "usable":
        raise ValueError("Capture is not marked usable by a human reviewer")
    if annotation.get("cycle_label") not in LABELS:
        raise ValueError("Capture needs an explicit complete or partial cycle label")
    participant = annotation.get("participant_code")
    if not isinstance(participant, int) or not 1 <= participant <= 1_000_000:
        raise ValueError("Capture needs a numeric non-identifying participant code")
    if exercise not in EXERCISES:
        raise ValueError("Exercise is not supported by the first webcam research model")
    frames = capture.get("frames")
    if not isinstance(frames, list) or len(frames) < 12:
        raise ValueError("Capture needs at least 12 pose frames")
    points = []
    for frame in frames:
        landmarks = frame.get("image_landmarks")
        if not isinstance(landmarks, list) or len(landmarks) != 33:
            raise ValueError("Every frame needs 33 image landmarks")
        points.append(
            [[point[axis] for axis in ("x", "y", "z", "visibility")] for point in landmarks]
        )
    result = np.asarray(points, dtype=np.float32)
    if not np.isfinite(result).all():
        raise ValueError("Landmarks contain non-finite values")
    return result, LABELS[annotation["cycle_label"]], {
        "capture_id": capture.get("id"),
        "subject": participant,
        "exercise": EXERCISES[exercise],
        "exercise_id": exercise,
        "label_source": "human-local-annotation",
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("captures", type=Path, nargs="+", help="Explicitly exported JSON files")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    poses, labels, metadata, rejected = [], [], [], []
    for path in args.captures:
        try:
            pose, label, record = capture_to_sample(json.loads(path.read_text()))
            poses.append(pose)
            labels.append(label)
            metadata.append(record)
        except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
            rejected.append({"file": path.name, "reason": str(error)})
    if not poses:
        raise ValueError("No explicitly consented, reviewed local captures were accepted")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        args.output,
        poses=np.asarray(poses, dtype=object),
        labels=np.asarray(labels, dtype=np.int64),
        metadata=np.asarray(metadata, dtype=object),
    )
    args.output.with_suffix(".json").write_text(
        json.dumps(
            {
                "schema": SCHEMA,
                "source": "explicitly-exported-local-pose-captures-v1",
                "included": len(poses),
                "rejected": rejected,
                "warning": "Research-only human labels. This archive cannot establish movement correctness, safety, range of motion, or a medical result.",
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    )
    print(json.dumps({"included": len(poses), "rejected": len(rejected)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
