from __future__ import annotations

import asyncio
import os

from app.core.database import close_mongo_connection, connect_to_mongo, mongo
from app.repositories.email_repo import EmailRepository
from app.repositories.task_repo import TaskRepository
from app.repositories.user_repo import UserRepository
from app.services.email_service import EmailService
from app.services.queue_service import QueueService
from app.services.scheduler_service import SchedulerService


async def _run() -> dict:
    await connect_to_mongo()
    assert mongo.database is not None

    organization_id = os.getenv("SCHEDULER_ORGANIZATION_ID", "").strip()
    actor_id = os.getenv("SCHEDULER_ACTOR_ID", "system")
    due_soon_days = int(os.getenv("SCHEDULER_DUE_SOON_DAYS", "1"))

    scheduler_service = SchedulerService(
        task_repo=TaskRepository(mongo.database),
        email_service=EmailService(
            email_repo=EmailRepository(mongo.database),
            queue_service=QueueService(),
        ),
        user_repo=UserRepository(mongo.database),
    )
    if organization_id and organization_id != "*":
        organization_ids = [organization_id]
    else:
        raw_org_ids = await mongo.database["users"].distinct("organization_id")
        organization_ids = [str(item).strip() for item in raw_org_ids if str(item).strip()]

    results: list[dict] = []
    for org_id in organization_ids:
        overdue_result = await scheduler_service.run_overdue_task_scan(
            organization_id=org_id,
            actor_id=actor_id,
        )
        due_soon_result = await scheduler_service.run_due_soon_task_scan(
            organization_id=org_id,
            actor_id=actor_id,
            days_ahead=due_soon_days,
        )
        results.append(
            {
                "organization_id": org_id,
                "overdue": overdue_result,
                "due_soon": due_soon_result,
            }
        )

    await close_mongo_connection()
    if len(results) == 1:
        return results[0]
    return {"processed_organizations": len(results), "results": results}


def handler(event: dict, context: object) -> dict:
    result = asyncio.run(_run())
    return {"statusCode": 200, "body": result, "event": event}
