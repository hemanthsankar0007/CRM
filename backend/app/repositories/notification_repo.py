from __future__ import annotations

from typing import Any

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.repositories.base_repo import BaseRepository
from app.utils.helpers import serialize_mongo_document, to_object_id, utc_now


class NotificationRepository(BaseRepository):
    def __init__(self, db: AsyncIOMotorDatabase) -> None:
        super().__init__(db, "notifications")

    async def list_for_user(
        self,
        *,
        organization_id: str,
        user_id: str,
        unread_only: bool = False,
        limit: int = 30,
    ) -> list[dict[str, Any]]:
        query: dict[str, Any] = {
            "organization_id": organization_id,
            "user_id": user_id,
        }
        if unread_only:
            query["is_read"] = False

        cursor = self.collection.find(query).sort("created_at", -1).limit(limit)
        docs = await cursor.to_list(length=limit)
        return [serialize_mongo_document(doc) for doc in docs if doc is not None]

    async def count_unread_for_user(self, *, organization_id: str, user_id: str) -> int:
        return int(
            await self.collection.count_documents(
                {
                    "organization_id": organization_id,
                    "user_id": user_id,
                    "is_read": False,
                }
            )
        )

    async def mark_read(
        self,
        *,
        notification_id: str,
        organization_id: str,
        user_id: str,
    ) -> dict[str, Any] | None:
        await self.collection.update_one(
            {
                "_id": to_object_id(notification_id),
                "organization_id": organization_id,
                "user_id": user_id,
            },
            {
                "$set": {
                    "is_read": True,
                    "read_at": utc_now(),
                    "updated_at": utc_now(),
                }
            },
        )
        doc = await self.collection.find_one(
            {
                "_id": to_object_id(notification_id),
                "organization_id": organization_id,
                "user_id": user_id,
            }
        )
        return serialize_mongo_document(doc)

    async def mark_all_read(self, *, organization_id: str, user_id: str) -> int:
        result = await self.collection.update_many(
            {
                "organization_id": organization_id,
                "user_id": user_id,
                "is_read": False,
            },
            {
                "$set": {
                    "is_read": True,
                    "read_at": utc_now(),
                    "updated_at": utc_now(),
                }
            },
        )
        return int(result.modified_count)

    async def delete_for_user(
        self,
        *,
        notification_id: str,
        organization_id: str,
        user_id: str,
    ) -> bool:
        result = await self.collection.delete_one(
            {
                "_id": to_object_id(notification_id),
                "organization_id": organization_id,
                "user_id": user_id,
            }
        )
        return bool(result.deleted_count)

    async def clear_for_user(self, *, organization_id: str, user_id: str) -> int:
        result = await self.collection.delete_many(
            {
                "organization_id": organization_id,
                "user_id": user_id,
            }
        )
        return int(result.deleted_count)
