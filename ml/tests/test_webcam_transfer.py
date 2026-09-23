import numpy as np
import pytest

from ml.movement.webcam_transfer import (
    MEDIAPIPE,
    SCHEMA,
    WebcamRecognizer,
    canonical,
    webcam_features,
)


def common_points():
    points = np.zeros((32, 8, 3), dtype=np.float32)
    points[:] = [
        [-0.2, 0.5, 0],
        [-0.3, 0.3, 0],
        [-0.3, 0.1, 0],
        [0.2, 0.5, 0],
        [0.3, 0.3, 0],
        [0.3, 0.1, 0],
        [-0.15, 0, 0],
        [0.15, 0, 0],
    ]
    points[:, 2, 1] += np.sin(np.linspace(0, np.pi, 32)) * 0.3
    return points


def body():
    frames = np.zeros((32, 33, 4), dtype=np.float32)
    frames[:, :, 3] = 0.99
    frames[:, MEDIAPIPE, :3] = common_points()
    return {
        "schema": SCHEMA,
        "segmented_repetition": True,
        "frames": frames.tolist(),
        "timestamps_ms": list(range(0, 3200, 100)),
    }


def test_body_frame_is_invariant_to_origin_scale_and_proper_axis_rotation():
    points = common_points()
    rotation = np.array([[-1, 0, 0], [0, -1, 0], [0, 0, 1]])
    np.testing.assert_allclose(
        canonical(points),
        canonical(points @ rotation * 1.2 + [1, 2, 3]),
        atol=2e-6,
    )


def test_world_landmarks_use_exact_same_common_joints():
    np.testing.assert_allclose(webcam_features(body()), canonical(common_points()))


@pytest.mark.parametrize(
    "issue",
    ["short", "gap", "invisible", "nonfinite", "static", "image_schema", "unsplit"],
)
def test_bad_capture_rejected_before_inference(issue):
    payload = body()
    if issue == "short":
        payload["frames"] = payload["frames"][:5]
    elif issue == "gap":
        payload["timestamps_ms"][20:] = list(range(5000, 6200, 100))
    elif issue == "invisible":
        payload["frames"][10][11][3] = 0.1
    elif issue == "nonfinite":
        payload["frames"][10][11][0] = float("nan")
    elif issue == "static":
        payload["frames"] = [payload["frames"][0]] * 32
    elif issue == "image_schema":
        payload["schema"] = "image-normalized"
    else:
        payload["segmented_repetition"] = False
    with pytest.raises(ValueError):
        webcam_features(payload)


def test_missing_weights_do_not_fabricate_a_prediction(tmp_path):
    assert WebcamRecognizer(tmp_path).predict(body()) == {
        "status": "model_unavailable",
        "prediction": None,
        "scores": None,
    }
