import pytest
from conftest import register


@pytest.mark.asyncio
async def test_refresh_rotation_rejects_reuse(client):
    tokens = await register(client)
    refreshed = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert refreshed.status_code == 200
    reused = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert reused.status_code == 401


@pytest.mark.asyncio
async def test_admin_self_registration_is_blocked(client):
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "admin@example.com",
            "password": "StrongPassword123!",
            "full_name": "Admin",
            "role": "system_admin",
        },
    )
    assert response.status_code == 403
