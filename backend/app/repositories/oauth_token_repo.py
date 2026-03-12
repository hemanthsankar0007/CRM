from __future__ import annotations

from datetime import datetime
from typing import Any

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import OAuthProvider
from app.repositories.base_repo import BaseRepository
from app.utils.helpers import sanitize_for_mongo, serialize_mongo_document, utc_now


class OAuthTokenRepository(BaseRepository):
    def __init__(self, db: AsyncIOMotorDatabase) -> None:
        super().__init__(db, "oauth_tokens")

    async def get_by_user_and_provider(
        self,
        *,
        user_id: str,
        provider: OAuthProvider,
    ) -> dict[str, Any] | None:
        doc = await self.collection.find_one({"user_id": user_id, "provider": provider})
        return serialize_mongo_document(doc)

    async def upsert_for_user(
        self,
        *,
        user_id: str,
        organization_id: str,
        provider: OAuthProvider,
        encrypted_access_token: str,
        encrypted_refresh_token: str,
        token_expiry: datetime,
        connected_email: str,
        scopes: list[str],
        created_by: str,
    ) -> dict[str, Any]:
        """Insert or replace the OAuth token record for a user/provider pair."""
        now = utc_now()
        payload = sanitize_for_mongo(
            {
                "user_id": user_id,
                "organization_id": organization_id,
                "provider": provider,
                "encrypted_access_token": encrypted_access_token,
                "encrypted_refresh_token": encrypted_refresh_token,
                "token_expiry": token_expiry,
                "connected_email": connected_email,
                "scopes": scopes,
                "created_by": created_by,
                "updated_at": now,
            }
        )
        result = await self.collection.find_one_and_update(
            {"user_id": user_id, "provider": provider},
            {"$set": payload, "$setOnInsert": {"created_at": now}},
            upsert=True,
            return_document=True,
        )
        return serialize_mongo_document(result)  # type: ignore[return-value]

    async def delete_for_user(self, *, user_id: str, provider: OAuthProvider) -> bool:
        result = await self.collection.delete_one({"user_id": user_id, "provider": provider})
        return result.deleted_count > 0
