from __future__ import annotations

from datetime import date

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.repositories.base_repo import BaseRepository
from app.utils.helpers import serialize_mongo_document


class TaskRepository(BaseRepository):
    def __init__(self, db: AsyncIOMotorDatabase) -> None:
        super().__init__(db, "tasks")

    async def list_overdue(self, *, organization_id: str, as_of: date) -> list[dict]:
        as_of_iso = as_of.isoformat()
        cursor = self.collection.find(
            {
                "organization_id": organization_id,
                # due_date is stored as ISO date strings (YYYY-MM-DD)
                "due_date": {"$lt": as_of_iso},
                "status": {"$ne": "completed"},
            }
        )
        items = await cursor.to_list(length=500)
        return [serialize_mongo_document(item) for item in items if item is not None]

    async def list_due_between(
        self,
        *,
        organization_id: str,
        start_date: date,
        end_date: date,
    ) -> list[dict]:
        start_iso = start_date.isoformat()
        end_iso = end_date.isoformat()
        cursor = self.collection.find(
            {
                "organization_id": organization_id,
                # due_date is stored as ISO date strings (YYYY-MM-DD)
                "due_date": {"$gte": start_iso, "$lte": end_iso},
                "status": {"$ne": "completed"},
            }
        )
        items = await cursor.to_list(length=1000)
        return [serialize_mongo_document(item) for item in items if item is not None]
