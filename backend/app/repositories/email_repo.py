from __future__ import annotations

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import EmailJobStatus
from app.repositories.base_repo import BaseRepository


class EmailRepository(BaseRepository):
    def __init__(self, db: AsyncIOMotorDatabase) -> None:
        super().__init__(db, "email_jobs")

    async def list_by_status(self, *, organization_id: str, status: EmailJobStatus) -> list[dict]:
        return await self.list(organization_id=organization_id, filters={"status": status})

