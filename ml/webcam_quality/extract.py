"""Extract local MediaPipe landmarks from verified research videos.

Raw videos stay under ignored ``ml/data``.  This script writes only pose arrays
and provenance required to reproduce a research experiment.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .data import SCHEMA
from .source import local_path


def _imports():
    try:
        import cv2
        import mediapipe as mp
    except ImportError as error:
        raise RuntimeError(
            "Install ml/requirements-webcam.txt before pose extraction"
        ) from error
    return cv2, mp


def extract_video(path: Path, detector, cv2, target_hz: float = 10.0) -> np.ndarray:
    capture = cv2.VideoCapture(str(path))
    fps = float(capture.get(cv2.CAP_PROP_FPS) or 0)
    stride = max(1, round(fps / target_hz)) if fps else 3
    frames, index = [], 0
    while True:
        ok, frame = capture.read()
        if not ok:
            break
        if index % stride == 0:
            result = detector.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            if result.pose_landmarks:
                frames.append(
                    np.array(
                        [
                            [p.x, p.y, p.z, p.visibility]
                            for p in result.pose_landmarks.landmark
                        ],
                        dtype=np.float32,
                    )
                )
        index += 1
    capture.release()
    return np.stack(frames) if frames else np.empty((0, 33, 4), dtype=np.float32)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--videos", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--target-hz", type=float, default=10.0)
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    if not manifest.get("complete_listing") or any(
        row.get("label") not in {0, 1} for row in manifest["files"]
    ):
        raise ValueError("Manifest must be complete and contain source folder labels")
    cv2, mp = _imports()
    poses, labels, metadata, excluded = [], [], [], []
    with mp.solutions.pose.Pose(
        static_image_mode=False,
        model_complexity=1,
        min_detection_confidence=0.5,
        min_tracking_confidence=0.5,
    ) as detector:
        for record in manifest["files"]:
            path = local_path(record, args.videos)
            if not path.exists():
                excluded.append(
                    {"file": record["filename"], "reason": "not_downloaded"}
                )
                continue
            pose = extract_video(path, detector, cv2, args.target_hz)
            if len(pose) < 12:
                excluded.append(
                    {"file": record["filename"], "reason": "insufficient_pose_frames"}
                )
                continue
            poses.append(pose)
            labels.append(record["label"])
            metadata.append(
                {
                    key: record[key]
                    for key in (
                        "filename",
                        "subject",
                        "exercise",
                        "status_code",
                        "take",
                        "sha256",
                    )
                }
            )
    if not poses:
        raise ValueError("No pose sequences extracted")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        args.output,
        poses=np.array(poses, dtype=object),
        labels=np.array(labels),
        metadata=np.array(metadata, dtype=object),
    )
    args.output.with_suffix(".json").write_text(
        json.dumps(
            {
                "schema": SCHEMA,
                "target_hz": args.target_hz,
                "included": len(poses),
                "excluded": excluded,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    )


if __name__ == "__main__":
    main()
