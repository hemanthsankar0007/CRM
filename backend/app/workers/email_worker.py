"""Email Queue Worker

Run as a standalone process (background task or Lambda) to drain the email
job queue and dispatch messages via the appropriate provider.

Usage (local):
    python -m app.workers.email_worker

Usage (Lambda):
    Point the Lambda handler at ``app.workers.email_worker.lambda_handler``.

The worker implements a simple two-path strategy:
  1. **SQS mode** — polls the SQS queue, processes each message, deletes on
     success, leaves on queue (to re-drive DLQ) on permanent failure.
  2. **DB-poll mode** (fallback) — scans MongoDB for jobs in PENDING or QUEUED
     status and dispatches them directly.  Used for local dev without AWS.

Retry policy: up to MAX_RETRIES (3) attempts per job.  On every failure the
worker increments ``retry_count`` and updates ``error_message``.  After
MAX_RETRIES the job is marked FAILED and no further attempts are made.
"""

from __future__ import annotations

import asyncio
import json
import logging
from asyncio import get_event_loop
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from functools import partial
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import get_settings
from app.core.constants import EmailJobStatus
from app.core.database import close_mongo_connection, connect_to_mongo, mongo
from app.repositories.email_repo import EmailRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.services.email_service import EmailService
from app.services.queue_service import QueueService

logger = logging.getLogger(__name__)

MAX_RETRIES = 3
_executor = ThreadPoolExecutor(max_workers=2)
MAX_SQS_VISIBILITY_TIMEOUT_SECONDS = 43_200


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _build_email_service(db: Any) -> EmailService:
    return EmailService(
        email_repo=EmailRepository(db),
        queue_service=QueueService(),
        oauth_token_repo=OAuthTokenRepository(db),
    )


# ---------------------------------------------------------------------------
# SQS-based worker
# ---------------------------------------------------------------------------

async def _process_job(job: dict[str, Any], email_service: EmailService) -> None:
    """Dispatch one job with retry tracking."""
    job_id: str = job["id"]
    organization_id: str = job["organization_id"]
    retry_count: int = int(job.get("retry_count", 0))
    email_repo = email_service.email_repo

    scheduled_for = job.get("scheduled_for")
    if scheduled_for:
        if isinstance(scheduled_for, str):
            try:
                scheduled_for = datetime.fromisoformat(scheduled_for)
            except ValueError:
                scheduled_for = None
        if scheduled_for is not None:
            if scheduled_for.tzinfo is None:
                scheduled_for = scheduled_for.replace(tzinfo=UTC)
            if scheduled_for > datetime.now(UTC):
                return

    try:
        await email_service.dispatch_email_job(job=job)
        logger.info("Email job %s dispatched successfully.", job_id)
    except Exception as exc:  # noqa: BLE001
        retry_count += 1
        error_msg = str(exc)
        logger.warning(
            "Email job %s failed (attempt %d/%d): %s",
            job_id, retry_count, MAX_RETRIES, error_msg,
        )
        if retry_count >= MAX_RETRIES:
            logger.error("Email job %s permanently failed after %d attempts.", job_id, MAX_RETRIES)
            await email_repo.update_by_id(
                item_id=job_id,
                organization_id=organization_id,
                payload={
                    "status": EmailJobStatus.FAILED,
                    "retry_count": retry_count,
                    "error_message": error_msg,
                },
            )
        else:
            await email_repo.update_by_id(
                item_id=job_id,
                organization_id=organization_id,
                payload={
                    "status": EmailJobStatus.QUEUED,
                    "retry_count": retry_count,
                    "error_message": error_msg,
                },
            )


def _parse_scheduled_for(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value)
        except ValueError:
            return None
    else:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt


async def run_sqs_worker(*, db: Any, settings: Any) -> None:
    """Poll SQS for one batch of messages, process, delete successful ones."""
    email_service = _build_email_service(db)
    email_repo = email_service.email_repo

    loop = get_event_loop()
    client = boto3.client(
        "sqs",
        region_name=settings.SES_REGION,
        **(
            {
                "aws_access_key_id": settings.AWS_ACCESS_KEY_ID,
                "aws_secret_access_key": settings.AWS_SECRET_ACCESS_KEY,
            }
            if settings.AWS_ACCESS_KEY_ID
            else {}
        ),
    )

    fn = partial(
        client.receive_message,
        QueueUrl=settings.SQS_QUEUE_URL,
        MaxNumberOfMessages=10,
        WaitTimeSeconds=5,
    )
    response = await loop.run_in_executor(_executor, fn)
    messages = response.get("Messages", [])
    logger.info("SQS poll returned %d message(s).", len(messages))

    for sqs_message in messages:
        receipt_handle = sqs_message["ReceiptHandle"]
        try:
            body = json.loads(sqs_message["Body"])
            job_id: str = body["email_job_id"]
            organization_id: str = body["organization_id"]
        except (json.JSONDecodeError, KeyError):
            logger.exception("Malformed SQS message, deleting: %s", sqs_message.get("Body"))
            await loop.run_in_executor(
                _executor,
                partial(client.delete_message, QueueUrl=settings.SQS_QUEUE_URL, ReceiptHandle=receipt_handle),
            )
            continue

        job = await email_repo.get_by_id(item_id=job_id, organization_id=organization_id)
        if job is None:
            logger.warning("Job %s not found in DB, skipping.", job_id)
            await loop.run_in_executor(
                _executor,
                partial(client.delete_message, QueueUrl=settings.SQS_QUEUE_URL, ReceiptHandle=receipt_handle),
            )
            continue

        if job.get("status") == EmailJobStatus.SENT:
            await loop.run_in_executor(
                _executor,
                partial(client.delete_message, QueueUrl=settings.SQS_QUEUE_URL, ReceiptHandle=receipt_handle),
            )
            continue

        scheduled_for = _parse_scheduled_for(job.get("scheduled_for"))
        if scheduled_for and scheduled_for > datetime.now(UTC):
            wait_seconds = int((scheduled_for - datetime.now(UTC)).total_seconds())
            visibility_timeout = min(
                MAX_SQS_VISIBILITY_TIMEOUT_SECONDS,
                max(30, wait_seconds),
            )
            try:
                await loop.run_in_executor(
                    _executor,
                    partial(
                        client.change_message_visibility,
                        QueueUrl=settings.SQS_QUEUE_URL,
                        ReceiptHandle=receipt_handle,
                        VisibilityTimeout=visibility_timeout,
                    ),
                )
            except (BotoCoreError, ClientError):
                logger.exception("Could not extend visibility timeout for scheduled job %s", job_id)
            continue

        await _process_job(job, email_service)

        # Delete terminal jobs from SQS.
        refreshed = await email_repo.get_by_id(item_id=job_id, organization_id=organization_id)
        if refreshed and refreshed.get("status") in {EmailJobStatus.SENT, EmailJobStatus.FAILED}:
            try:
                await loop.run_in_executor(
                    _executor,
                    partial(client.delete_message, QueueUrl=settings.SQS_QUEUE_URL, ReceiptHandle=receipt_handle),
                )
            except (BotoCoreError, ClientError):
                logger.exception("Could not delete SQS message %s", receipt_handle)


# ---------------------------------------------------------------------------
# DB-poll worker (local dev fallback)
# ---------------------------------------------------------------------------

async def run_db_poll_worker(*, db: Any) -> int:
    """Scan MongoDB for pending/queued jobs and dispatch them. Returns job count."""
    email_service = _build_email_service(db)
    email_repo = email_service.email_repo

    # Gather all org IDs that have pending jobs (basic approach: no cross-org query)
    # We query without org filter by using a direct collection scan.
    now = datetime.now(UTC)
    pending_docs = await email_repo.collection.find(
        {
            "status": {"$in": [EmailJobStatus.PENDING, EmailJobStatus.QUEUED]},
            "retry_count": {"$lt": MAX_RETRIES},
            "$or": [
                {"scheduled_for": None},
                {"scheduled_for": {"$lte": now}},
            ],
        }
    ).to_list(length=50)

    from app.utils.helpers import serialize_mongo_document

    jobs = [serialize_mongo_document(d) for d in pending_docs if d is not None]
    logger.info("DB-poll: found %d pending job(s).", len(jobs))

    for job in jobs:
        await _process_job(job, email_service)

    return len(jobs)


# ---------------------------------------------------------------------------
# Entry points
# ---------------------------------------------------------------------------

async def _run_once() -> dict:
    await connect_to_mongo()
    assert mongo.database is not None
    settings = get_settings()

    if settings.SQS_QUEUE_URL:
        logger.info("SQS mode: queue %s", settings.SQS_QUEUE_URL)
        await run_sqs_worker(db=mongo.database, settings=settings)
        result = {"mode": "sqs", "queue_url": settings.SQS_QUEUE_URL}
    else:
        logger.info("DB-poll mode (no SQS_QUEUE_URL configured)")
        count = await run_db_poll_worker(db=mongo.database)
        result = {"mode": "db_poll", "jobs_processed": count}

    await close_mongo_connection()
    return result


def lambda_handler(event: dict, context: object) -> dict:
    """AWS Lambda entry point."""
    result = asyncio.run(_run_once())
    return {"statusCode": 200, "body": result}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(_run_once())
