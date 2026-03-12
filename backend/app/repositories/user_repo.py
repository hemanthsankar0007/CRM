from __future__ import annotations

from typing import Any

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.repositories.base_repo import BaseRepository
from app.utils.helpers import serialize_mongo_document, to_object_id


class UserRepository(BaseRepository):
    def __init__(self, db: AsyncIOMotorDatabase) -> None:
        super().__init__(db, "users")

    async def get_by_id(self, *, user_id: str, organization_id: str) -> dict[str, Any] | None:
        user = await self.collection.find_one({"_id": to_object_id(user_id), "organization_id": organization_id})
        return serialize_mongo_document(user)

    async def get_by_email(self, *, email: str, organization_id: str | None = None) -> dict[str, Any] | None:
        query: dict[str, Any] = {"email": email.lower()}
        if organization_id is not None:
            query["organization_id"] = organization_id
        user = await self.collection.find_one(query)
        return serialize_mongo_document(user)

    async def list_by_email(self, *, email: str) -> list[dict[str, Any]]:
        cursor = self.collection.find({"email": email.lower()}).sort("created_at", -1)
        users = await cursor.to_list(length=20)
        return [serialize_mongo_document(user) for user in users if user is not None]

    async def list_admins(self, *, organization_id: str) -> list[dict[str, Any]]:
        """Return all active admin users for the given organisation."""
        from app.core.constants import UserRole  # local import to avoid circular
        cursor = self.collection.find(
            {"organization_id": organization_id, "role": UserRole.ADMIN, "is_active": True}
        )
        users = await cursor.to_list(length=100)
        return [serialize_mongo_document(u) for u in users if u is not None]
