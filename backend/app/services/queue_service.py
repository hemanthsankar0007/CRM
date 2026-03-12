from __future__ import annotations

import json
import logging
from asyncio import get_event_loop
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_executor = ThreadPoolExecutor(max_workers=4)


class QueueService:
    """AWS SQS integration layer.

    Falls back gracefully when ``SQS_QUEUE_URL`` is not configured so that
    local development works without AWS credentials.
    """

    def __init__(self) -> None:
        self.settings = get_settings()
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            kwargs: dict[str, Any] = {"region_name": self.settings.SES_REGION}
            if self.settings.AWS_ACCESS_KEY_ID:
                kwargs["aws_access_key_id"] = self.settings.AWS_ACCESS_KEY_ID
                kwargs["aws_secret_access_key"] = self.settings.AWS_SECRET_ACCESS_KEY
            self._client = boto3.client("sqs", **kwargs)
        return self._client

    async def _send_message(self, message_body: str) -> dict[str, Any]:
        loop = get_event_loop()
        fn = partial(
            self._get_client().send_message,
            QueueUrl=self.settings.SQS_QUEUE_URL,
            MessageBody=message_body,
        )
        return await loop.run_in_executor(_executor, fn)  # type: ignore[return-value]

    async def publish_email_job(self, *, email_job_id: str, organization_id: str) -> dict:
        if not self.settings.SQS_QUEUE_URL:
            logger.debug("SQS_QUEUE_URL not configured — skipping queue publish for job %s", email_job_id)
            return {
                "queued": False,
                "reason": "SQS_QUEUE_URL not configured",
                "email_job_id": email_job_id,
                "organization_id": organization_id,
            }

        message = json.dumps({"email_job_id": email_job_id, "organization_id": organization_id})
        try:
            response = await self._send_message(message)
            logger.info("Published email job %s to SQS (message id: %s)", email_job_id, response.get("MessageId"))
            return {
                "queued": True,
                "queue_url": self.settings.SQS_QUEUE_URL,
                "message_id": response.get("MessageId"),
                "email_job_id": email_job_id,
                "organization_id": organization_id,
            }
        except (BotoCoreError, ClientError) as exc:
            logger.exception("Failed to publish email job %s to SQS: %s", email_job_id, exc)
            return {
                "queued": False,
                "reason": str(exc),
                "email_job_id": email_job_id,
                "organization_id": organization_id,
            }

