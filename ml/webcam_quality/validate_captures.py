"""Compare the local technical repetition counter with human annotations.

Input is an explicitly exported RehabBridge pose-capture JSON. The output
contains counts and error summaries only: no video, audio, landmark coordinates,
or health interpretation is emitted.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

UPPER_BODY = (11, 12, 13, 14, 15, 16)
SUPPORTED = {"arm-forward", "arm-side", "elbow"}


def _points(frame: dict) -> np.ndarray:
    points = frame.get("image_landmarks")
    if not isinstance(points, list) or len(points) != 33:
        raise ValueError("Expected exactly 33 image landmarks")
    result = np.asarray(
        [[point["x"], point["y"], point["z"], point["visibility"]] for point in points],
        dtype=np.float32,
    )
    if not np.isfinite(result).all():
        raise ValueError("Landmarks contain non-finite values")
    return result


def _best_arm(points: np.ndarray) -> tuple[tuple[int, int, int], float]:
    candidates = ((11, 13, 15), (12, 14, 16))
    return max(
        ((arm, float(points[list(arm), 3].mean())) for arm in candidates),
        key=lambda item: item[1],
    )


def phase(exercise: str, points: np.ndarray) -> str:
    upper_quality = float(points[list(UPPER_BODY), 3].mean())
    arm, arm_quality = _best_arm(points)
    if upper_quality < 0.45 or arm_quality < 0.45:
        return "unknown"
    shoulder, elbow, wrist = points[list(arm), :2]
    if exercise == "elbow":
        first, second = shoulder - elbow, wrist - elbow
        denominator = np.linalg.norm(first) * np.linalg.norm(second)
        if denominator == 0:
            return "unknown"
        degrees = np.degrees(
            np.arccos(np.clip(float(np.dot(first, second) / denominator), -1, 1))
        )
        return "active" if degrees <= 110 else "rest" if degrees >= 150 else "middle"
    lift = float(shoulder[1] - wrist[1])
    return "active" if lift >= 0.14 else "rest" if lift <= 0.04 else "middle"


def technical_count(exercise: str, frames: list[dict]) -> dict[str, int]:
    """Mirror the renderer's rest → active → rest technical transition rule."""
    current, active_at, saw_middle = "unknown", 0, False
    reps = incomplete = fast = 0
    for frame in frames:
        observed = phase(exercise, _points(frame))
        timestamp = int(frame["timestamp_ms"])
        if observed == "unknown":
            current, active_at, saw_middle = "unknown", 0, False
            continue
        if current == "unknown":
            if observed == "rest":
                current = "rest"
            continue
        if observed == "middle":
            if current != "active":
                current, saw_middle = observed, True
        elif observed == "active" and current != "active":
            current, active_at, saw_middle = observed, timestamp, False
        elif observed == "rest" and current == "active":
            reps += 1
            fast += int(timestamp - active_at < 650)
            current, active_at, saw_middle = "rest", 0, False
        elif observed == "rest" and current == "middle" and saw_middle:
            incomplete += 1
            current, saw_middle = "rest", False
        else:
            current, saw_middle = observed, False
    return {
        "technical_reps": reps,
        "incomplete_attempts": incomplete,
        "fast_reps": fast,
    }


def validate_capture(capture: dict) -> dict:
    annotation = capture.get("annotation") or {}
    if capture.get("consent_to_local_keypoints") is not True:
        raise ValueError("Capture lacks explicit local-keypoint consent")
    if annotation.get("dataset_status") != "usable":
        raise ValueError("Capture is not marked usable by a human reviewer")
    manual = annotation.get("manual_rep_count")
    if not isinstance(manual, int) or not 0 <= manual <= 1000:
        raise ValueError("Usable capture needs a manual repetition count")
    exercise = capture.get("exercise_id")
    if exercise not in SUPPORTED:
        raise ValueError("Exercise is unsupported by the technical counter")
    result = technical_count(exercise, capture.get("frames") or [])
    return {
        "capture_id": capture.get("id"),
        "exercise_id": exercise,
        "manual_reps": manual,
        **result,
        "absolute_error": abs(result["technical_reps"] - manual),
    }


def summary(rows: list[dict]) -> dict:
    if not rows:
        raise ValueError("No usable annotated captures")
    grouped: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        grouped[row["exercise_id"]].append(row)
    by_exercise = {}
    for exercise, values in grouped.items():
        error = np.asarray([value["absolute_error"] for value in values])
        by_exercise[exercise] = {
            "captures": len(values),
            "mean_absolute_error": float(error.mean()),
            "exact_match_rate": float((error == 0).mean()),
        }
    return {
        "schema": "rehabbridge-technical-repetition-validation-v1",
        "captures": len(rows),
        "by_exercise": by_exercise,
        "warning": "Technical validation only. It does not establish movement correctness, safety, range of motion, or a medical result.",
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "captures", type=Path, nargs="+", help="Explicitly exported JSON files"
    )
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    rows = []
    rejected = []
    for path in args.captures:
        try:
            rows.append(validate_capture(json.loads(path.read_text())))
        except (
            OSError,
            ValueError,
            KeyError,
            TypeError,
            json.JSONDecodeError,
        ) as error:
            rejected.append({"file": path.name, "reason": str(error)})
    report = {**summary(rows), "records": rows, "rejected": rejected}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(
        json.dumps(
            {"validated": len(rows), "rejected": len(rejected)}, ensure_ascii=False
        )
    )


if __name__ == "__main__":
    main()
