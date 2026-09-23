from ml.webcam_quality.validate_captures import (
    summary,
    technical_count,
    validate_capture,
)


def frame(timestamp, wrist_y):
    points = []
    for index in range(33):
        points.append({"x": 0.5, "y": 0.5, "z": 0, "visibility": 0.99})
    points[11].update(x=0.4, y=0.5)
    points[13].update(x=0.35, y=0.6)
    points[15].update(x=0.3, y=wrist_y)
    return {"timestamp_ms": timestamp, "image_landmarks": points}


def capture():
    return {
        "id": "local-example",
        "exercise_id": "arm-forward",
        "consent_to_local_keypoints": True,
        "annotation": {"dataset_status": "usable", "manual_rep_count": 1},
        "frames": [frame(0, 0.5), frame(600, 0.3), frame(1400, 0.5)],
    }


def test_count_matches_one_complete_cycle():
    assert technical_count("arm-forward", capture()["frames"])["technical_reps"] == 1


def test_validation_uses_manual_count_without_medical_output():
    row = validate_capture(capture())
    report = summary([row])
    assert row["absolute_error"] == 0
    assert report["by_exercise"]["arm-forward"]["exact_match_rate"] == 1
    assert "safety" in report["warning"]
