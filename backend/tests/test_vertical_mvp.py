import io
import wave

import pytest
from conftest import register


def wav_bytes(seconds: float = 0.2) -> bytes:
    stream = io.BytesIO()
    with wave.open(stream, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(b"\x00\x00" * int(16000 * seconds))
    return stream.getvalue()


@pytest.mark.asyncio
async def test_complete_vertical_mvp(client):
    tokens = await register(client)
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    patient_response = await client.post(
        "/api/v1/patients",
        headers=headers,
        json={"full_name": "Patient One", "diagnosis_notes": [], "limitations": []},
    )
    assert patient_response.status_code == 201
    patient_id = patient_response.json()["id"]

    assessment_response = await client.post(
        "/api/v1/assessments",
        headers=headers,
        json={"patient_id": patient_id, "module": "speech"},
    )
    assert assessment_response.status_code == 201
    assessment_id = assessment_response.json()["id"]

    for kind in ("audio", "ai_analysis"):
        consent = await client.post(
            "/api/v1/consents",
            headers=headers,
            json={"patient_id": patient_id, "kind": kind, "granted": True},
        )
        assert consent.status_code == 201

    speech_response = await client.post(
        f"/api/v1/speech/assessments/{assessment_id}/audio",
        headers=headers,
        data={"ai_consent": "true"},
        files={"file": ("voice.wav", wav_bytes(), "audio/wav")},
    )
    assert speech_response.status_code == 201, speech_response.text
    speech_data = speech_response.json()["data"]
    assert speech_data["status"] == "inconclusive"
    assert speech_data["probabilities"] is None
    assert speech_data["provider_status"]["wav2vec2_bilstm"] in {
        "disabled",
        "model_unavailable",
    }

    exercise_response = await client.post(
        "/api/v1/exercises",
        headers=headers,
        json={
            "title": "Speech breathing",
            "module": "speech",
            "description": "Safe demo exercise",
            "instructions": ["Stop if uncomfortable"],
            "difficulty": 1,
        },
    )
    assert exercise_response.status_code == 201
    exercise_id = exercise_response.json()["id"]

    plan_response = await client.post(
        "/api/v1/plans",
        headers=headers,
        json={
            "patient_id": patient_id,
            "title": "First plan",
            "ai_generated": True,
            "exercises": [
                {
                    "exercise_id": exercise_id,
                    "days_of_week": [1, 3, 5],
                    "duration_minutes": 10,
                    "repetitions": 5,
                    "difficulty": 1,
                    "restrictions": [],
                    "order": 1,
                }
            ],
        },
    )
    assert plan_response.status_code == 201
    assert plan_response.json()["status"] == "draft"
    plan_id = plan_response.json()["id"]

    confirmed = await client.post(f"/api/v1/plans/{plan_id}/confirm", headers=headers)
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "active"

    session_response = await client.post(
        "/api/v1/sessions",
        headers=headers,
        json={"patient_id": patient_id, "plan_id": plan_id, "exercise_id": exercise_id},
    )
    session_id = session_response.json()["id"]
    completed = await client.post(
        f"/api/v1/sessions/{session_id}/complete",
        headers=headers,
        json={
            "status": "completed",
            "pain_level": 1,
            "fatigue_level": 2,
            "metrics": [{"name": "repetitions", "value": 5, "unit": "count"}],
        },
    )
    assert completed.status_code == 200

    progress = await client.get(f"/api/v1/progress/{patient_id}", headers=headers)
    assert progress.status_code == 200
    assert progress.json()["sessions_completed"] == 1


@pytest.mark.asyncio
async def test_invalid_audio_is_rejected(client):
    tokens = await register(client)
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    patient = (
        await client.post(
            "/api/v1/patients",
            headers=headers,
            json={"full_name": "Patient", "diagnosis_notes": [], "limitations": []},
        )
    ).json()
    assessment = (
        await client.post(
            "/api/v1/assessments",
            headers=headers,
            json={"patient_id": patient["id"], "module": "speech"},
        )
    ).json()
    response = await client.post(
        f"/api/v1/speech/assessments/{assessment['id']}/audio",
        headers=headers,
        data={"ai_consent": "true"},
        files={"file": ("malware.exe", b"not audio", "application/octet-stream")},
    )
    assert response.status_code == 415


@pytest.mark.asyncio
async def test_self_guided_movement_speech_and_validation_endpoints(client):
    tokens = await register(client, email="patient-self-guided@example.com", role="patient")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    onboarding = await client.post(
        "/api/v1/onboarding",
        headers=headers,
        json={
            "recovery_goals": ["movement", "speech"],
            "current_level": "Поднимаю, но с трудом",
            "limitations": ["Усталость"],
            "preferred_session_duration": 10,
        },
    )
    assert onboarding.status_code == 200, onboarding.text
    plan = onboarding.json()["daily_plan"]
    assert [item["type"] for item in plan["items"]][:2] == ["movement", "speech"]

    daily_plan = await client.get("/api/v1/daily-plan", headers=headers)
    assert daily_plan.status_code == 200

    movement = await client.post("/api/v1/movement/baseline/start", headers=headers)
    assert movement.status_code == 200
    movement_id = movement.json()["id"]
    completed = await client.post(
        f"/api/v1/movement/session/complete?session_id={movement_id}",
        headers=headers,
        json={
            "keypoints": [
                {"timestamp_ms": 0, "person_visible": True, "primary_angle": 25},
                {"timestamp_ms": 900, "person_visible": True, "primary_angle": 78},
                {"timestamp_ms": 1800, "person_visible": True, "primary_angle": 30},
            ],
            "pain_level": 1,
            "fatigue_level": 3,
            "perceived_difficulty": "normal",
        },
    )
    assert completed.status_code == 200, completed.text
    assert completed.json()["rep_count"] == 1
    assert completed.json()["estimated_rom"] > 0

    speech = await client.post("/api/v1/speech/assessment/start", headers=headers)
    assert speech.status_code == 200
    assert speech.json()["baseline_session"] is True
    recommendations = await client.get("/api/v1/speech/recommendations", headers=headers)
    assert recommendations.status_code == 200
    assert "Речевое дыхание" in recommendations.json()["recommended_exercises"]

    validation = await client.post(
        "/api/v1/validation/movement",
        headers=headers,
        json={
            "session_id": movement_id,
            "predicted_values": {"predicted_reps": 1},
            "manual_values": {"manual_reps": 1},
            "error_metrics": {"rep_count_error": 0},
            "notes": "demo validation",
        },
    )
    assert validation.status_code == 200
    assert validation.json()["session_type"] == "movement"

    progress = await client.get("/api/v1/progress", headers=headers)
    assert progress.status_code == 200
    assert progress.json()["movement_summary"]["completed_sessions"] == 1
