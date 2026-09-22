from __future__ import annotations

from copy import deepcopy
from typing import Any, Protocol

from motor.motor_asyncio import AsyncIOMotorClient


class Store(Protocol):
    async def insert(self, collection: str, document: dict[str, Any]) -> dict[str, Any]: ...
    async def find_one(self, collection: str, query: dict[str, Any]) -> dict[str, Any] | None: ...
    async def find_many(self, collection: str, query: dict[str, Any]) -> list[dict[str, Any]]: ...
    async def update(
        self, collection: str, document_id: str, values: dict[str, Any]
    ) -> dict[str, Any] | None: ...
    async def delete(self, collection: str, query: dict[str, Any]) -> int: ...


def _matches(document: dict[str, Any], query: dict[str, Any]) -> bool:
    return all(document.get(key) == value for key, value in query.items())


class MemoryStore:
    def __init__(self) -> None:
        self.data: dict[str, dict[str, dict[str, Any]]] = {}

    async def insert(self, collection: str, document: dict[str, Any]) -> dict[str, Any]:
        doc = deepcopy(document)
        self.data.setdefault(collection, {})[doc["id"]] = doc
        return deepcopy(doc)

    async def find_one(self, collection: str, query: dict[str, Any]) -> dict[str, Any] | None:
        for document in self.data.get(collection, {}).values():
            if _matches(document, query):
                return deepcopy(document)
        return None

    async def find_many(self, collection: str, query: dict[str, Any]) -> list[dict[str, Any]]:
        return [
            deepcopy(document)
            for document in self.data.get(collection, {}).values()
            if _matches(document, query)
        ]

    async def update(
        self, collection: str, document_id: str, values: dict[str, Any]
    ) -> dict[str, Any] | None:
        document = self.data.get(collection, {}).get(document_id)
        if not document:
            return None
        document.update(deepcopy(values))
        return deepcopy(document)

    async def delete(self, collection: str, query: dict[str, Any]) -> int:
        ids = [
            document_id
            for document_id, document in self.data.get(collection, {}).items()
            if _matches(document, query)
        ]
        for document_id in ids:
            del self.data[collection][document_id]
        return len(ids)


class MongoStore:
    def __init__(self, url: str, database: str) -> None:
        self.client = AsyncIOMotorClient(url)
        self.db = self.client[database]

    async def ping(self) -> None:
        await self.client.admin.command("ping")

    async def ensure_indexes(self) -> None:
        await self.db.users.create_index("email", unique=True)
        await self.db.assignments.create_index([("specialist_id", 1), ("patient_id", 1)])
        await self.db.audit_logs.create_index([("patient_id", 1), ("created_at", -1)])

    async def insert(self, collection: str, document: dict[str, Any]) -> dict[str, Any]:
        doc = deepcopy(document)
        doc["_id"] = doc["id"]
        await self.db[collection].insert_one(doc)
        doc.pop("_id", None)
        return doc

    async def find_one(self, collection: str, query: dict[str, Any]) -> dict[str, Any] | None:
        document = await self.db[collection].find_one(query)
        if document:
            document.pop("_id", None)
        return document

    async def find_many(self, collection: str, query: dict[str, Any]) -> list[dict[str, Any]]:
        result = []
        async for document in self.db[collection].find(query):
            document.pop("_id", None)
            result.append(document)
        return result

    async def update(
        self, collection: str, document_id: str, values: dict[str, Any]
    ) -> dict[str, Any] | None:
        await self.db[collection].update_one({"id": document_id}, {"$set": values})
        return await self.find_one(collection, {"id": document_id})

    async def delete(self, collection: str, query: dict[str, Any]) -> int:
        result = await self.db[collection].delete_many(query)
        return result.deleted_count

    def close(self) -> None:
        self.client.close()
