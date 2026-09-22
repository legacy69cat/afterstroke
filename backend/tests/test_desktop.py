import io
import wave

import pytest
from fastapi.testclient import TestClient

from app.desktop_api import create_desktop_app

TOKEN = "test-desktop-token-" + "x" * 40
HEADERS = {"Authorization": f"Bearer {TOKEN}"}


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
