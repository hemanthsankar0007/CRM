from __future__ import annotations

from typing import Any

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.utils.helpers import sanitize_for_mongo, serialize_mongo_document, to_object_id, utc_now


class BaseRepository:
    def __init__(self, db: AsyncIOMotorDatabase, collection_name: str) -> None:
        self.collection = db[collection_name]

    async def create(self, payload: dict[str, Any]) -> dict[str, Any]:
        safe_payload = sanitize_for_mongo(payload)
        result = await self.collection.insert_one(safe_payload)
        created = await self.collection.find_one({"_id": result.inserted_id})
        assert created is not None
        return serialize_mongo_document(created)  # type: ignore[return-value]

    async def get_by_id(self, *, item_id: str, organization_id: str) -> dict[str, Any] | None:
        item = await self.collection.find_one({"_id": to_object_id(item_id), "organization_id": organization_id})
        return serialize_mongo_document(item)

    async def list(self, *, organization_id: str, filters: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        query = {"organization_id": organization_id, **(filters or {})}
        cursor = self.collection.find(query).sort("created_at", -1)
        items: list[dict[str, Any]] = []
        while True:
            batch = await cursor.to_list(length=500)
            if not batch:
                break
            items.extend(batch)
            if len(batch) < 500:
                break
        return [serialize_mongo_document(item) for item in items if item is not None]

    async def update_by_id(
        self,
        *,
        item_id: str,
        organization_id: str,
        payload: dict[str, Any],
    ) -> dict[str, Any] | None:
        safe_payload = sanitize_for_mongo(payload)
        update_payload = {**safe_payload, "updated_at": utc_now()}
        await self.collection.update_one(
            {"_id": to_object_id(item_id), "organization_id": organization_id},
            {"$set": update_payload},
        )
        updated = await self.collection.find_one({"_id": to_object_id(item_id), "organization_id": organization_id})
        return serialize_mongo_document(updated)

    async def delete_by_id(self, *, item_id: str, organization_id: str) -> bool:
        result = await self.collection.delete_one({"_id": to_object_id(item_id), "organization_id": organization_id})
        return result.deleted_count > 0
