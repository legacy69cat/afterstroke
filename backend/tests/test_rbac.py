import pytest
from conftest import register

from app.main import app


@pytest.mark.asyncio
async def test_specialist_cannot_read_unassigned_patient(client):
    first = await register(client, "first@example.com")
    first_headers = {"Authorization": f"Bearer {first['access_token']}"}
    patient = (
        await client.post(
            "/api/v1/patients",
            headers=first_headers,
            json={"full_name": "Private Patient", "diagnosis_notes": [], "limitations": []},
        )
    ).json()

    second = await register(client, "second@example.com")
    response = await client.get(
        f"/api/v1/patients/{patient['id']}",
        headers={"Authorization": f"Bearer {second['access_token']}"},
    )
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_patient_sees_only_linked_profile(client):
    doctor = await register(client, "doctor2@example.com")
    patient = (
        await client.post(
            "/api/v1/patients",
            headers={"Authorization": f"Bearer {doctor['access_token']}"},
            json={"full_name": "Linked Patient", "diagnosis_notes": [], "limitations": []},
        )
    ).json()
    patient_tokens = await register(client, "patient@example.com", "patient")
    await app.state.store.update(
        "users", patient_tokens["user"]["id"], {"patient_id": patient["id"]}
    )
    response = await client.get(
        "/api/v1/patients",
        headers={"Authorization": f"Bearer {patient_tokens['access_token']}"},
    )
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [patient["id"]]
