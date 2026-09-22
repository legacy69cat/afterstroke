import os

os.environ["USE_MEMORY_STORE"] = "true"
os.environ["JWT_SECRET"] = "test-secret-that-is-long-enough"
os.environ["SPEECH_MOCK_MODE"] = "true"
os.environ["UPLOAD_DIR"] = "/tmp/rehabbridge-tests"

import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest_asyncio.fixture
async def client():
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as test_client:
            yield test_client


async def register(client, email="doctor@example.com", role="doctor"):
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123!",
            "full_name": "Test User",
            "role": role,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()
