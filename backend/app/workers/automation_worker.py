"""Automation Scheduler Worker

Runs as a background asyncio task (started from app lifespan).
Polls every 60 seconds for due AutomationJob documents and sends them.

Usage (standalone):
    python -m app.workers.automation_worker
"""
from __future__ import annotations

import asyncio
import logging
import socket
import uuid

from app.core.constants import AutomationJobStatus
from app.core.database import close_mongo_connection, connect_to_mongo, mongo
from app.repositories.activity_repo import ActivityRepository
from app.repositories.automation_repo import (
    AutomationEnrollmentRepository,
    AutomationJobRepository,
    AutomationRuleRepository,
)
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.services.activity_service import ActivityService
from app.services.automation_service import AutomationService

logger = logging.getLogger(__name__)

POLL_INTERVAL_SECONDS = 60
PROCESSING_STALE_SECONDS = 15 * 60
CLAIM_BATCH_SIZE = 200
WORKER_ID = f"{socket.gethostname()}-{uuid.uuid4().hex[:8]}"


def _build_service(db) -> AutomationService:
    return AutomationService(
        rule_repo=AutomationRuleRepository(db),
        enrollment_repo=AutomationEnrollmentRepository(db),
        job_repo=AutomationJobRepository(db),
        customer_repo=CustomerRepository(db),
        oauth_token_repo=OAuthTokenRepository(db),
        activity_service=ActivityService(activity_repo=ActivityRepository(db)),
        deal_repo=DealRepository(db),
    )


async def run_once() -> None:
    """Process all due jobs once across all organizations."""
    db = mongo.database
    if db is None:
        logger.warning("Automation worker: DB not connected, skipping tick.")
        return

    job_repo = AutomationJobRepository(db)
    claimed_jobs = await job_repo.claim_due_jobs(
        worker_id=WORKER_ID,
        limit=CLAIM_BATCH_SIZE,
        stale_after_seconds=PROCESSING_STALE_SECONDS,
    )
    if not claimed_jobs:
        return

    logger.info("Automation worker: claimed %d due job(s).", len(claimed_jobs))
    service = _build_service(db)
    for job in claimed_jobs:
        try:
            await service._send_job(job)  # noqa: SLF001
            # If job wasn't transitioned by the service (for example paused rule),
            # release it back to pending so it can be retried on future ticks.
            refreshed = await job_repo.get_by_id(
                item_id=str(job.get("id") or ""),
                organization_id=str(job.get("organization_id") or ""),
            )
            if refreshed and refreshed.get("status") == AutomationJobStatus.PROCESSING:
                await service._mark_job(  # noqa: SLF001
                    job_id=str(job.get("id") or ""),
                    organization_id=str(job.get("organization_id") or ""),
                    job_status=AutomationJobStatus.PENDING,
                    reason=None,
                )
        except Exception as exc:  # noqa: BLE001
            logger.warning("Automation job %s failed: %s", job.get("id"), exc)
            try:
                await service._mark_job(  # noqa: SLF001
                    job_id=str(job.get("id") or ""),
                    organization_id=str(job.get("organization_id") or ""),
                    job_status=AutomationJobStatus.FAILED,
                    reason=str(exc),
                )
            except Exception:  # noqa: BLE001
                logger.exception("Could not mark automation job %s as failed", job.get("id"))


async def run_loop() -> None:
    """Continuous polling loop — intended to be run as an asyncio Task."""
    logger.info(
        "Automation scheduler started (worker_id=%s, interval=%ds).",
        WORKER_ID,
        POLL_INTERVAL_SECONDS,
    )
    while True:
        try:
            await run_once()
        except Exception as exc:  # noqa: BLE001
            logger.exception("Automation scheduler tick error: %s", exc)
        await asyncio.sleep(POLL_INTERVAL_SECONDS)


# ─── Standalone entry point ───────────────────────────────────────────────────

async def _main() -> None:
    await connect_to_mongo()
    try:
        await run_loop()
    finally:
        await close_mongo_connection()


if __name__ == "__main__":
    asyncio.run(_main())
