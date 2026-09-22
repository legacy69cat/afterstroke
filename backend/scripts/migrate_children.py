"""Idempotently copy legacy `children` documents into `patients`.

The legacy collection remains untouched. Each migrated patient keeps
`legacy_child_uuid`, enabling compatibility and rollback.
"""

import asyncio
import sys
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from motor.motor_asyncio import AsyncIOMotorClient

from app.config import get_settings


async def main():
    settings = get_settings()
    client = AsyncIOMotorClient(settings.mongo_url)
    database = client[settings.mongo_db]
    migrated = 0
    async for child in database.children.find({}):
        legacy_uuid = str(child.get("uuid") or child["_id"])
        if await database.patients.find_one({"legacy_child_uuid": legacy_uuid}):
            continue
        now = datetime.now(UTC)
        patient_id = str(uuid4())
        await database.patients.insert_one(
            {
                "_id": patient_id,
                "id": patient_id,
                "full_name": child.get("name", "Legacy patient"),
                "birth_date": None,
                "diagnosis_notes": child.get("diagnosis", []),
                "limitations": [],
                "clinic_id": None,
                "user_id": None,
                "legacy_child_uuid": legacy_uuid,
                "created_at": now,
                "updated_at": now,
            }
        )
        doctor_id = str(child.get("doctor_id", ""))
        if doctor_id:
            assignment_id = str(uuid4())
            await database.assignments.insert_one(
                {
                    "_id": assignment_id,
                    "id": assignment_id,
                    "specialist_id": doctor_id,
                    "patient_id": patient_id,
                    "clinic_id": None,
                    "active": True,
                    "created_at": now,
                    "updated_at": now,
                }
            )
        migrated += 1
    client.close()
    print(f"Migrated patients: {migrated}")


if __name__ == "__main__":
    asyncio.run(main())
