import numpy as np
import pytest

from ml.webcam_quality.data import FRAMES, preprocess, subject_split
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
