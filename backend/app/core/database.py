from __future__ import annotations

from typing import AsyncIterator

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, IndexModel

from app.core.config import get_settings


class MongoDB:
    client: AsyncIOMotorClient | None = None
    database: AsyncIOMotorDatabase | None = None


mongo = MongoDB()


async def connect_to_mongo() -> None:
    settings = get_settings()
    if mongo.client is not None:
        return

    mongo.client = AsyncIOMotorClient(
        settings.MONGODB_URI,
        maxPoolSize=10,   # Lambda: each instance gets a small pool; scale horizontally
        minPoolSize=1,    # Don't hold idle connections — Lambda may be frozen between reqs
        serverSelectionTimeoutMS=5000,
        connectTimeoutMS=5000,
    )
    mongo.database = mongo.client[settings.MONGODB_DB_NAME]
    await mongo.client.admin.command("ping")


async def close_mongo_connection() -> None:
    if mongo.client is None:
        return
    mongo.client.close()
    mongo.client = None
    mongo.database = None


async def get_db() -> AsyncIterator[AsyncIOMotorDatabase]:
    if mongo.database is None:
        await connect_to_mongo()
    assert mongo.database is not None
    yield mongo.database


async def ensure_indexes() -> None:
    if mongo.database is None:
        return

    db = mongo.database

    await db.users.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("email", ASCENDING)], unique=True),
        ]
    )
    await db.customers.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("owner_id", ASCENDING)]),
        ]
    )
    await db.companies.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("name", ASCENDING)]),
        ]
    )
    await db.deals.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("stage", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("owner_id", ASCENDING)]),
        ]
    )
    await db.tasks.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("due_date", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("assigned_to", ASCENDING)]),
        ]
    )
    await db.support_cases.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("status", ASCENDING)]),
        ]
    )
    await db.email_jobs.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("status", ASCENDING)]),
            IndexModel([("status", ASCENDING), ("scheduled_for", ASCENDING)]),
            IndexModel([("created_at", ASCENDING)]),
        ]
    )
    await db.activities.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("entity_type", ASCENDING), ("entity_id", ASCENDING)]),
        ]
    )
    await db.notifications.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("user_id", ASCENDING), ("is_read", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("user_id", ASCENDING), ("created_at", ASCENDING)]),
        ]
    )
    await db.automation_rules.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("status", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("trigger", ASCENDING)]),
        ]
    )
    await db.automation_enrollments.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel(
                [("organization_id", ASCENDING), ("rule_id", ASCENDING), ("customer_id", ASCENDING)],
                unique=True,
                partialFilterExpression={"status": "active"},
            ),
            IndexModel([("organization_id", ASCENDING), ("status", ASCENDING)]),
        ]
    )
    await db.automation_jobs.create_indexes(
        [
            IndexModel([("organization_id", ASCENDING)]),
            IndexModel([("status", ASCENDING), ("scheduled_time", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("rule_id", ASCENDING)]),
            IndexModel([("organization_id", ASCENDING), ("enrollment_id", ASCENDING)]),
        ]
    )
