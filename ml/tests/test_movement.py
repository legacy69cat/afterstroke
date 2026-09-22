"""Synthetic fixtures only for software tests, never used as model training data."""

import io
import json
import zipfile

import numpy as np
import pytest
import torch
from sklearn.ensemble import RandomForestClassifier

from ml.movement.data import (
    LABELS,
    PREPROCESS_VERSION,
    SCHEMA,
    load_archive,
    preprocess,
    statistical_features,
    subject_split,
)
from ml.movement.download import checksum
from ml.movement.forest import predict_forest, save_forest
from ml.movement.infer import MovementRecognizer
from ml.movement.model import TemporalConvNet


@pytest.fixture
def frames():
    result = np.zeros((40, 25, 3), dtype=np.float32)
    result[:, :, 2] = 2.0
    result[:, 4, 0] = -0.2
    result[:, 8, 0] = 0.2
    result[:, 6, 1] = np.sin(np.linspace(0, np.pi, 40)) * 0.5
    return result


def test_normalization_shape_and_finite(frames):
    result = preprocess(frames)
    assert result.shape == (60, 64)
    assert result.dtype == np.float32
    assert np.isfinite(result).all()


def test_translation_and_scale_invariance(frames):
    np.testing.assert_allclose(
        preprocess(frames), preprocess(frames * 1.5 + [1, 2, 3]), atol=2e-6
    )


def test_flat_official_format(frames):
    np.testing.assert_array_equal(
        preprocess(frames), preprocess(frames.reshape(40, 75))
    )


@pytest.mark.parametrize(
    "value",
    [
        np.zeros((12, 25, 3)),
        np.zeros((40, 33, 3)),
        np.zeros((40, 25, 3)),
        np.full((40, 25, 3), np.nan),
        np.full((40, 25, 3), np.inf),
        np.zeros((3601, 25, 3)),
    ],
)
def test_invalid_coordinates_rejected(value):
    with pytest.raises(ValueError):
        preprocess(value)


def test_split_has_no_people_in_common():
    people = list(range(101, 108)) + list(range(201, 208)) + list(range(301, 308))
    splits = subject_split(people)
    assert splits == subject_split(people)
    groups = [set(ids) for ids in splits.values()]
    assert (
        not groups[0] & groups[1]
        and not groups[0] & groups[2]
        and not groups[1] & groups[2]
    )
    assert set.union(*groups) == set(people)
    for ids in groups:
        assert {i // 100 for i in ids} == {1, 2, 3}


def test_loader_exclusions_and_duplicates(tmp_path, frames):
    file = tmp_path / "sample.zip"
    buffer = io.StringIO()
    np.savetxt(buffer, frames.reshape(40, 75), delimiter=",")
    with zipfile.ZipFile(file, "w") as archive:
        for name in [
            "101_18_0_1_1_stand",
            "102_18_0_1_1_stand",
            "217_18_0_1_1_stand",
            "201_18_0_1_3_stand",
            "103_18_8_1_1_stand",
        ]:
            archive.writestr(f"SkeletonData/Simplified/{name}.txt", buffer.getvalue())
    x, y, samples, audit = load_archive(file)
    assert len(x) == len(y) == len(samples) == 1
    assert audit["exclusions"] == {
        "exact_duplicate_sequence": 1,
        "outside_upper_limb_scope": 1,
        "unassignable_correctness_3": 1,
        "subject_217_partial_recording": 1,
    }


def test_safe_forest_matches_sklearn(tmp_path):
    rng = np.random.default_rng(12)
    x = rng.normal(size=(100, 30)).astype(np.float32)
    y = np.arange(100) % 7
    model = RandomForestClassifier(n_estimators=12, max_depth=6, random_state=12).fit(
        x, y
    )
    output = tmp_path / "forest.npz"
    save_forest(model, output)
    np.testing.assert_allclose(
        predict_forest(output, x), model.predict_proba(x), atol=1e-8
    )


def test_neural_backward(frames):
    torch.set_num_threads(2)
    model = TemporalConvNet()
    x = torch.from_numpy(np.stack([preprocess(frames)] * 2))
    output = model(x)
    assert output.shape == (2, 7)
    torch.nn.functional.cross_entropy(output, torch.tensor([0, 1])).backward()
    assert model.encoder[0].weight.grad is not None
    assert torch.isfinite(model.encoder[0].weight.grad).all()


@pytest.fixture
def recognizer(tmp_path, frames):
    x = statistical_features(np.stack([preprocess(frames)] * 7))
    forest = RandomForestClassifier(n_estimators=2, random_state=42).fit(
        x, np.arange(7)
    )
    artifact = tmp_path / "random-forest.npz"
    save_forest(forest, artifact)
    (tmp_path / "model.json").write_text(
        json.dumps(
            {
                "version": "unit-test-only",
                "selected": "random_forest",
                "artifact": artifact.name,
                "sha256": checksum(artifact),
                "schema": SCHEMA,
                "preprocessing": PREPROCESS_VERSION,
                "labels": LABELS,
                "experimental_abstention_threshold": 0.7,
            }
        )
    )
    return MovementRecognizer(tmp_path)


def test_unavailable_never_fakes_metrics(tmp_path, frames):
    result = MovementRecognizer(tmp_path).predict(
        frames, schema=SCHEMA, segmented_repetition=True
    )
    assert result["status"] == "model_unavailable"
    assert result["scores"] is None and result["medical_feedback"] is None


@pytest.mark.parametrize("schema,segmented", [("mediapipe-33", True), (SCHEMA, False)])
def test_webcam_and_continuous_stream_refused(recognizer, frames, schema, segmented):
    result = recognizer.predict(frames, schema=schema, segmented_repetition=segmented)
    assert result["status"] == "unsupported_input"
    assert result["scores"] is None


def test_uncertain_prediction_abstains(recognizer, frames):
    result = recognizer.predict(frames, schema=SCHEMA, segmented_repetition=True)
    assert result["status"] == "inconclusive"
    assert result["exercise"] is None and result["medical_feedback"] is None
    assert sum(result["scores"].values()) == pytest.approx(1.0)


def test_invalid_frames_inconclusive(recognizer):
    result = recognizer.predict([], schema=SCHEMA, segmented_repetition=True)
    assert result["status"] == "inconclusive" and result["scores"] is None


def test_corrupt_weights_rejected(recognizer):
    (recognizer.directory / "random-forest.npz").write_bytes(b"broken")
    with pytest.raises(ValueError, match="integrity"):
        MovementRecognizer(recognizer.directory)
