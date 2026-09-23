import io
import json
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.desktop_api import create_desktop_app, technical_count_capture

TOKEN = "test-desktop-token-" + "x" * 40
HEADERS = {"Authorization": f"Bearer {TOKEN}"}


@pytest.mark.parametrize(
    "example",
    json.loads((Path(__file__).resolve().parents[2] / "fixtures/movement-cycles.json").read_text()),
    ids=lambda example: example["name"],
)
def test_counter_matches_shared_cycle_contract(example):
    frames = []
    for index, phase in enumerate(example["phases"]):
        item = pose_frame(index * 700)
        item["image_landmarks"][11]["y"] = 0.5
        item["image_landmarks"][15]["y"] = {
            "rest": 0.5, "middle": 0.4, "active": 0.3, "unknown": 0.5,
        }[phase]
        if phase == "unknown":
            for point in item["image_landmarks"]:
                point["visibility"] = 0
        frames.append(item)
    result = technical_count_capture({
        "exercise_id": "arm-forward",
        "consent_to_local_keypoints": True,
        "annotation": {"dataset_status": "usable", "manual_rep_count": example["reps"]},
        "frames": frames,
    })
    assert result == {
        "manual_reps": example["reps"],
        "technical_reps": example["reps"],
        "incomplete_attempts": example["incomplete"],
        "fast_reps": example["fast"],
        "absolute_error": 0,
    }


@pytest.fixture
def desktop(tmp_path):
    return TestClient(create_desktop_app(tmp_path, TOKEN), headers=HEADERS)


def start(client, exercise="arm-forward"):
    response = client.post(
        "/api/desktop/sessions", json={"exercise_id": exercise, "baseline": True}
    )
    assert response.status_code == 201
    return response.json()


def feedback(**kwargs):
    return {
        "elapsed_seconds": 20,
        "manual_reps": 2,
        "step": 1,
        "pain": "none",
        "fatigue": "medium",
        "difficulty": "normal",
        **kwargs,
    }


def wav_bytes():
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(b"\x00\x00" * 16000)
    return buffer.getvalue()


def test_access_required(tmp_path):
    client = TestClient(create_desktop_app(tmp_path, TOKEN))
    for route in ["health", "profile", "exercises", "sessions", "export"]:
        assert client.get(f"/api/desktop/{route}").status_code == 401
    assert (
        client.get("/api/desktop/profile", headers={"Authorization": "Bearer wrong"}).status_code
        == 401
    )


def test_profile_survives_restart(tmp_path):
    client = TestClient(create_desktop_app(tmp_path, TOKEN), headers=HEADERS)
    assert client.get("/api/desktop/profile").json()["onboarding_completed"] is False
    assert (
        client.put(
            "/api/desktop/profile",
            json={"name": "Test", "goals": ["movement", "speech"], "onboarding_completed": True},
        ).status_code
        == 200
    )
    restarted = TestClient(create_desktop_app(tmp_path, TOKEN), headers=HEADERS)
    assert restarted.get("/api/desktop/profile").json()["name"] == "Test"


def test_session_roundtrip_and_no_invented_metrics(desktop):
    item = start(desktop)
    assert item["analysis"] == {"status": "not_available", "model_version": None, "metrics": None}
    route = f"/api/desktop/sessions/{item['id']}"
    assert desktop.put(route, json=feedback()).status_code == 200
    completed = desktop.post(route + "/complete", json=feedback()).json()
    assert completed["status"] == "completed"
    assert completed["manual_reps"] == 2
    assert desktop.put(route, json=feedback()).status_code == 409
    assert desktop.get("/api/desktop/export").json()["sessions"][0]["id"] == item["id"]
    assert desktop.delete(route).status_code == 204
    assert desktop.get("/api/desktop/sessions").json() == []


def test_technical_rep_count_is_kept_separate_from_manual_count(desktop):
    item = start(desktop)
    route = f"/api/desktop/sessions/{item['id']}"
    result = desktop.put(route, json=feedback(technical_reps=3)).json()
    assert result["manual_reps"] == 2
    assert result["technical_reps"] == 3


def test_one_draft_and_valid_exercise(desktop):
    assert desktop.post("/api/desktop/sessions", json={"exercise_id": "fake"}).status_code == 422
    start(desktop)
    assert desktop.post("/api/desktop/sessions", json={"exercise_id": "elbow"}).status_code == 409


@pytest.mark.parametrize(
    "fields",
    [
        {"elapsed_seconds": -1},
        {"manual_reps": -1},
        {"step": 4},
        {"pain": "invalid"},
        {"estimated_rom": 90},
    ],
)
def test_invalid_or_automatic_metrics_rejected(desktop, fields):
    item = start(desktop)
    assert (
        desktop.put(f"/api/desktop/sessions/{item['id']}", json=feedback(**fields)).status_code
        == 422
    )


def test_feedback_and_time_required(desktop):
    item = start(desktop)
    route = f"/api/desktop/sessions/{item['id']}/complete"
    assert desktop.post(route, json=feedback(pain=None)).status_code == 422
    assert desktop.post(route, json=feedback(elapsed_seconds=0)).status_code == 422


def test_safety_event_not_lost(desktop):
    item = start(desktop)
    route = f"/api/desktop/sessions/{item['id']}"
    desktop.put(route, json=feedback(safety_event="pain"))
    response = desktop.put(route, json=feedback(safety_event=None))
    assert response.json()["safety_event"] == "pain"


def test_audio_consent_validation_playback_delete(desktop):
    item = start(desktop, "reading")
    route = f"/api/desktop/sessions/{item['id']}/audio"
    headers = {"Content-Type": "audio/wav", "X-Audio-Consent": "local-recording"}
    assert (
        desktop.put(route, content=wav_bytes(), headers={"Content-Type": "audio/wav"}).status_code
        == 403
    )
    assert desktop.put(route, content=b"not-audio" * 20, headers=headers).status_code == 422
    assert (
        desktop.put(
            route, content=wav_bytes(), headers={**headers, "Content-Type": "video/webm"}
        ).status_code
        == 415
    )
    assert desktop.put(route, content=wav_bytes(), headers=headers).status_code == 200
    assert desktop.get(route).content == wav_bytes()
    assert desktop.get("/api/desktop/sessions").json()[0]["has_audio"] is True
    desktop.delete(f"/api/desktop/sessions/{item['id']}")
    assert desktop.get(route).status_code == 404


def test_audio_size_limit(desktop):
    item = start(desktop, "reading")
    response = desktop.put(
        f"/api/desktop/sessions/{item['id']}/audio",
        content=b"x" * (20 * 1024 * 1024 + 1),
        headers={"Content-Type": "audio/webm", "X-Audio-Consent": "local-recording"},
    )
    assert response.status_code == 413


def test_no_audio_for_movement(desktop):
    item = start(desktop)
    response = desktop.put(
        f"/api/desktop/sessions/{item['id']}/audio",
        content=wav_bytes(),
        headers={"Content-Type": "audio/wav", "X-Audio-Consent": "local-recording"},
    )
    assert response.status_code == 409


def pose_frame(timestamp):
    image = [{"x": 0.5, "y": 0.5, "z": 0, "visibility": 0.9, "presence": 0.9} for _ in range(33)]
    world = [{"x": 0, "y": 0, "z": 0, "visibility": 0.9, "presence": 0.9} for _ in range(33)]
    return {"timestamp_ms": timestamp, "image_landmarks": image, "world_landmarks": world}


def pose_capture(**kwargs):
    return {
        "exercise_id": "arm-forward",
        "consent_to_local_keypoints": True,
        "protocol_version": "pose-capture-v1",
        "frames": [pose_frame(index * 200) for index in range(10)],
        **kwargs,
    }


def test_pose_capture_is_opt_in_local_data_with_export_and_delete(desktop):
    route = "/api/desktop/research/pose-captures"
    denied = desktop.post(route, json=pose_capture(consent_to_local_keypoints=False))
    assert denied.status_code == 422
    created = desktop.post(route, json=pose_capture(notes="camera on a shelf"))
    assert created.status_code == 201
    summary = created.json()
    assert "frames" not in summary
    assert summary["frame_count"] == 10
    assert summary["pose_provider"] == "mediapipe-pose-landmarker-lite"
    assert summary["annotation"]["dataset_status"] == "unreviewed"
    assert desktop.get(route).json() == [summary]
    full = desktop.get(f"{route}/{summary['id']}").json()
    assert len(full["frames"]) == 10
    assert "video" not in full and "audio" not in full
    assert desktop.get("/api/desktop/export").json()["pose_capture_count"] == 1
    assert desktop.delete(f"{route}/{summary['id']}").status_code == 204
    assert desktop.get(route).json() == []


def test_pose_capture_manual_annotation_is_explicit_and_editable(desktop):
    route = "/api/desktop/research/pose-captures"
    capture = desktop.post(route, json=pose_capture()).json()
    annotation = {
        "manual_rep_count": 4,
        "body_position": "seated",
        "camera_view": "front",
        "movement_side": "left",
        "dataset_status": "usable",
        "review_notes": "counted manually",
    }
    updated = desktop.put(f"{route}/{capture['id']}/annotation", json=annotation)
    assert updated.status_code == 200
    assert updated.json()["annotation"] == {
        **annotation,
        "participant_code": None,
        "cycle_label": "not_recorded",
    }
    assert desktop.get(f"{route}/{capture['id']}").json()["annotation"] == {
        **annotation,
        "participant_code": None,
        "cycle_label": "not_recorded",
    }
    assert (
        desktop.put(
            f"{route}/{capture['id']}/annotation",
            json={**annotation, "manual_rep_count": -1},
        ).status_code
        == 422
    )


def test_pose_capture_validation_is_local_and_excludes_raw_keypoints(desktop):
    route = "/api/desktop/research/pose-captures"
    frames = [
        pose_frame(timestamp)
        for timestamp in (0, 700, 1500, 2200, 3000, 3800, 4600, 5400, 6200, 7000)
    ]
    for frame, wrist_y in zip(
        frames, (0.5, 0.3, 0.5, 0.3, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5), strict=True
    ):
        frame["image_landmarks"][11]["y"] = 0.5
        frame["image_landmarks"][15]["y"] = wrist_y
    created = desktop.post(route, json=pose_capture(frames=frames)).json()
    desktop.put(
        f"{route}/{created['id']}/annotation",
        json={
            "manual_rep_count": 2,
            "body_position": "seated",
            "camera_view": "front",
            "movement_side": "left",
            "dataset_status": "usable",
            "review_notes": "manual count",
        },
    )
    report = desktop.get(route + "/validation")
    assert report.status_code == 200
    body = report.json()
    assert body["captures"] == 1
    assert body["records"][0]["technical_reps"] == 2
    assert "frames" not in body["records"][0]
    assert body["by_exercise"]["arm-forward"]["exact_match_rate"] == 1


@pytest.mark.parametrize(
    "payload",
    [
        pose_capture(exercise_id="reading"),
        pose_capture(frames=[pose_frame(index * 100) for index in range(10)]),
        pose_capture(frames=[pose_frame(2000 - index * 100) for index in range(10)]),
        pose_capture(frames=[pose_frame(index * 200) for index in range(301)]),
        pose_capture(extra_video="data:video/webm"),
    ],
)
def test_pose_capture_rejects_nonprotocol_or_oversized_data(desktop, payload):
    assert desktop.post("/api/desktop/research/pose-captures", json=payload).status_code == 422
