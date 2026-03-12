from __future__ import annotations

from datetime import UTC, datetime, timedelta

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument

from app.core.constants import AutomationEnrollmentStatus, AutomationJobStatus, AutomationStatus
from app.repositories.base_repo import BaseRepository
from app.utils.helpers import serialize_mongo_document


class AutomationRuleRepository(BaseRepository):
    def __init__(self, db: AsyncIOMotorDatabase) -> None:
        super().__init__(db, "automation_rules")

    async def list_active(self, *, organization_id: str) -> list[dict]:
        return await self.list(
            organization_id=organization_id,
            filters={"status": AutomationStatus.ACTIVE},
        )


class AutomationEnrollmentRepository(BaseRepository):
    def __init__(self, db: AsyncIOMotorDatabase) -> None:
        super().__init__(db, "automation_enrollments")

    async def get_active_enrollment(
        self, *, rule_id: str, customer_id: str, organization_id: str
    ) -> dict | None:
        doc = await self.collection.find_one({
            "rule_id": rule_id,
            "customer_id": customer_id,
            "organization_id": organization_id,
            "status": AutomationEnrollmentStatus.ACTIVE,
        })
        return serialize_mongo_document(doc)

    async def list_by_customer(self, *, customer_id: str, organization_id: str) -> list[dict]:
        return await self.list(organization_id=organization_id, filters={"customer_id": customer_id})

    async def list_by_rule(self, *, rule_id: str, organization_id: str) -> list[dict]:
        return await self.list(organization_id=organization_id, filters={"rule_id": rule_id})

    # legacy compat
    async def get_by_rule_and_customer(
        self, *, rule_id: str, customer_id: str, organization_id: str
    ) -> dict | None:
        return await self.get_active_enrollment(
            rule_id=rule_id, customer_id=customer_id, organization_id=organization_id
        )


class AutomationJobRepository(BaseRepository):
    def __init__(self, db: AsyncIOMotorDatabase) -> None:
        super().__init__(db, "automation_jobs")

    async def list_due(self, *, organization_id: str) -> list[dict]:
        now = datetime.now(UTC)
        query = {
            "organization_id": organization_id,
            "status": AutomationJobStatus.PENDING,
            "scheduled_time": {"$lte": now},
        }
        cursor = self.collection.find(query).sort("scheduled_time", 1)
        items = await cursor.to_list(length=500)
        return [serialize_mongo_document(item) for item in items if item is not None]

    async def list_all_due(self) -> list[dict]:
        now = datetime.now(UTC)
        query = {
            "status": AutomationJobStatus.PENDING,
            "scheduled_time": {"$lte": now},
        }
        cursor = self.collection.find(query).sort("scheduled_time", 1)
        items = await cursor.to_list(length=1000)
        return [serialize_mongo_document(item) for item in items if item is not None]

    async def claim_due_jobs(
        self,
        *,
        worker_id: str,
        limit: int = 200,
        stale_after_seconds: int = 900,
    ) -> list[dict]:
        """Atomically claim due jobs to avoid double-processing across workers.

        Jobs in ``processing`` are also reclaimable if stale beyond
        ``stale_after_seconds`` (worker crash recovery).
        """
        now = datetime.now(UTC)
        stale_before = now - timedelta(seconds=max(30, stale_after_seconds))
        claimed: list[dict] = []

        for _ in range(max(1, limit)):
            doc = await self.collection.find_one_and_update(
                {
                    "scheduled_time": {"$lte": now},
                    "$or": [
                        {"status": AutomationJobStatus.PENDING},
                        {
                            "status": AutomationJobStatus.PROCESSING,
                            "$or": [
                                {"processing_started_at": {"$lte": stale_before}},
                                {"processing_started_at": {"$exists": False}},
                            ],
                        },
                    ],
                },
                {
                    "$set": {
                        "status": AutomationJobStatus.PROCESSING,
                        "processing_started_at": now,
                        "processing_by": worker_id,
                        "updated_at": now,
                    }
                },
                sort=[("scheduled_time", 1)],
                return_document=ReturnDocument.AFTER,
            )
            if doc is None:
                break
            serialized = serialize_mongo_document(doc)
            if serialized is not None:
                claimed.append(serialized)
        return claimed

    async def already_scheduled(
        self, *, rule_id: str, customer_id: str, organization_id: str
    ) -> bool:
        doc = await self.collection.find_one({
            "organization_id": organization_id,
            "rule_id": rule_id,
            "customer_id": customer_id,
            "status": {"$in": [AutomationJobStatus.PENDING, AutomationJobStatus.SENT]},
        })
        return doc is not None

    async def count_sent_for_enrollment(
        self, *, enrollment_id: str, organization_id: str
    ) -> int:
        return await self.collection.count_documents({
            "enrollment_id": enrollment_id,
            "organization_id": organization_id,
            "status": AutomationJobStatus.SENT,
        })



