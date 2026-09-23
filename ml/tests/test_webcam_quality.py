import numpy as np
import pytest

from ml.webcam_quality.data import FRAMES, preprocess, subject_split
from ml.webcam_quality.local_captures import capture_to_sample
from ml.webcam_quality.source import annotate_labels, parse_status_mapping


def pose(frames=24):
    points = np.zeros((frames, 33, 4), dtype=np.float32)
    points[:, :, 3] = 0.99
    points[:, 11, :2] = (0.35, 0.45)
    points[:, 12, :2] = (0.65, 0.45)
    points[:, 13, :2] = (0.3, 0.6)
    points[:, 14, :2] = (0.7, 0.6)
    points[:, 15, :2] = (0.25, 0.75)
    points[:, 16, :2] = (0.75, 0.75)
    return points


def test_preprocess_is_fixed_shape():
    assert preprocess(pose()).shape == (48, FRAMES)


def test_preprocess_rejects_poor_visibility():
    bad = pose()
    bad[:, :, 3] = 0
    with pytest.raises(ValueError, match="visibility"):
        preprocess(bad)


def test_subject_split_is_disjoint():
    split = subject_split([1, 2, 3, 4, 5, 1])
    assert set(split["train"]).isdisjoint(split["validation"])
    assert set(split["train"]).isdisjoint(split["test"])


def test_labels_require_exact_explicit_mapping():
    manifest = {
        "status_codes_observed": ["00", "01"],
        "files": [{"status_code": "00"}, {"status_code": "01"}],
    }
    mapped = annotate_labels(
        manifest, parse_status_mapping(["00=complete", "01=incomplete"])
    )
    assert [row["label"] for row in mapped["files"]] == [1, 0]


def test_local_capture_requires_explicit_consent_review_and_human_label():
    frames = []
    for index, item in enumerate(pose(12)):
        frames.append(
            {
                "timestamp_ms": index * 200,
                "image_landmarks": [
                    {"x": float(x), "y": float(y), "z": float(z), "visibility": float(v)}
                    for x, y, z, v in item
                ],
            }
        )
    result, label, metadata = capture_to_sample(
        {
            "id": "explicit-local-sample",
            "exercise_id": "arm-forward",
            "consent_to_local_keypoints": True,
            "annotation": {
                "dataset_status": "usable",
                "participant_code": 42,
                "cycle_label": "complete_cycle",
            },
            "frames": frames,
        }
    )
    assert result.shape == (12, 33, 4)
    assert label == 1
    assert metadata["subject"] == 42
