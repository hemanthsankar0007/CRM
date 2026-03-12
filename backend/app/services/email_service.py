from __future__ import annotations

import base64
import json
import logging
from abc import ABC, abstractmethod
from asyncio import get_event_loop
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from functools import partial
from typing import Any

import boto3
import httpx
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import get_settings
from app.core.constants import EmailJobStatus, EmailJobType, Environment, OAuthProvider
from app.repositories.email_repo import EmailRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.services.queue_service import QueueService
from app.utils.token_encryption import decrypt_token, encrypt_token

logger = logging.getLogger(__name__)

_executor = ThreadPoolExecutor(max_workers=4)

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _utc_now() -> datetime:
    return datetime.now(UTC)


# ---------------------------------------------------------------------------
# Provider interface
# ---------------------------------------------------------------------------

class EmailProviderInterface(ABC):
    @abstractmethod
    async def send(self, payload: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError


# ---------------------------------------------------------------------------
# AWS SES provider (system / internal emails)
# ---------------------------------------------------------------------------

class SESProvider(EmailProviderInterface):
    """Sends via AWS SES.  Payload keys: to, subject, html_body, from_address."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            kwargs: dict[str, Any] = {"region_name": self.settings.SES_REGION}
            if self.settings.AWS_ACCESS_KEY_ID:
                kwargs["aws_access_key_id"] = self.settings.AWS_ACCESS_KEY_ID
                kwargs["aws_secret_access_key"] = self.settings.AWS_SECRET_ACCESS_KEY
            self._client = boto3.client("ses", **kwargs)
        return self._client

    async def send(self, payload: dict[str, Any]) -> dict[str, Any]:
        to_addresses = payload.get("to", [])
        if isinstance(to_addresses, str):
            to_addresses = [to_addresses]
        subject = str(payload.get("subject", "(no subject)"))
        html_body = str(payload.get("html_body", ""))
        default_sender = str(self.settings.SES_FROM_ADDRESS or "").strip() or "notifications@klyrocrm.app"
        from_address = str(payload.get("from_address") or default_sender)
        reply_to = payload.get("reply_to", [])
        if isinstance(reply_to, str):
            reply_to = [reply_to]

        if not to_addresses:
            raise ValueError("SESProvider.send: 'to' list is empty")

        send_kwargs: dict[str, Any] = {
            "Source": from_address,
            "Destination": {"ToAddresses": to_addresses},
            "Message": {
                "Subject": {"Data": subject, "Charset": "UTF-8"},
                "Body": {"Html": {"Data": html_body, "Charset": "UTF-8"}},
            },
        }
        if reply_to:
            send_kwargs["ReplyToAddresses"] = reply_to

        fn = partial(
            self._get_client().send_email,
            **send_kwargs,
        )
        loop = get_event_loop()
        try:
            response = await loop.run_in_executor(_executor, fn)
            logger.info("SES sent to %s, message id: %s", to_addresses, response.get("MessageId"))
            return {"provider": "ses", "accepted": True, "message_id": response.get("MessageId")}
        except (BotoCoreError, ClientError) as exc:
            logger.exception("SES send failed: %s", exc)
            raise RuntimeError(f"SES send failed: {exc}") from exc


# ---------------------------------------------------------------------------
# Gmail OAuth provider (customer-facing emails)
# ---------------------------------------------------------------------------

class GmailProvider(EmailProviderInterface):
    """Sends via Gmail API using the user's stored OAuth2 access token.

    Payload keys: to, subject, html_body, sender_user_id.
    Automatically refreshes the access token when expired.
    """

    GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
    GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"

    def __init__(self, oauth_token_repo: OAuthTokenRepository) -> None:
        self.oauth_token_repo = oauth_token_repo
        self.settings = get_settings()

    async def _refresh_access_token(self, token_doc: dict[str, Any]) -> tuple[str, datetime]:
        """Refresh Google access token using stored refresh token. Returns new (access_token, expiry)."""
        refresh_token = decrypt_token(token_doc["encrypted_refresh_token"])
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                self.GOOGLE_TOKEN_URL,
                data={
                    "client_id": self.settings.GOOGLE_CLIENT_ID,
                    "client_secret": self.settings.GOOGLE_CLIENT_SECRET,
                    "refresh_token": refresh_token,
                    "grant_type": "refresh_token",
                },
            )
        resp.raise_for_status()
        data = resp.json()
        new_access_token: str = data["access_token"]
        expires_in: int = data.get("expires_in", 3600)
        from datetime import timedelta
        expiry = _utc_now() + timedelta(seconds=expires_in)
        # Persist updated token
        await self.oauth_token_repo.upsert_for_user(
            user_id=token_doc["user_id"],
            organization_id=token_doc["organization_id"],
            provider=OAuthProvider.GOOGLE,
            encrypted_access_token=encrypt_token(new_access_token),
            encrypted_refresh_token=token_doc["encrypted_refresh_token"],
            token_expiry=expiry,
            connected_email=token_doc["connected_email"],
            scopes=token_doc.get("scopes", []),
            created_by=token_doc["created_by"],
        )
        return new_access_token, expiry

    async def send(self, payload: dict[str, Any]) -> dict[str, Any]:
        sender_user_id = payload.get("sender_user_id")
        if not sender_user_id:
            raise ValueError("GmailProvider.send: 'sender_user_id' required in payload")

        token_doc = await self.oauth_token_repo.get_by_user_and_provider(
            user_id=sender_user_id, provider=OAuthProvider.GOOGLE
        )
        if not token_doc:
            raise ValueError(f"No Google OAuth token found for user {sender_user_id}. Please connect Gmail first.")

        # Check expiry and refresh if needed
        expiry = token_doc["token_expiry"]
        if isinstance(expiry, str):
            expiry = datetime.fromisoformat(expiry)
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=UTC)

        if expiry <= _utc_now():
            access_token, _ = await self._refresh_access_token(token_doc)
        else:
            access_token = decrypt_token(token_doc["encrypted_access_token"])

        # Build RFC 2822 message
        to_address = payload.get("to", "")
        subject = str(payload.get("subject", "(no subject)"))
        html_body = str(payload.get("html_body", ""))
        from_address = token_doc["connected_email"]

        msg = MIMEMultipart("alternative")
        msg["To"] = to_address if isinstance(to_address, str) else ", ".join(to_address)
        msg["From"] = from_address
        msg["Subject"] = subject
        msg.attach(MIMEText(html_body, "html"))

        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("utf-8")

        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                self.GMAIL_SEND_URL,
                headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
                json={"raw": raw},
            )

        if resp.status_code not in (200, 201):
            raise RuntimeError(f"Gmail API error {resp.status_code}: {resp.text}")

        data = resp.json()
        logger.info("Gmail sent message id: %s", data.get("id"))
        return {"provider": "gmail", "accepted": True, "message_id": data.get("id")}


# ---------------------------------------------------------------------------
# EmailService (job orchestration)
# ---------------------------------------------------------------------------

class EmailService:
    def __init__(
        self,
        email_repo: EmailRepository,
        queue_service: QueueService,
        oauth_token_repo: OAuthTokenRepository | None = None,
    ) -> None:
        self.email_repo = email_repo
        self.queue_service = queue_service
        self._oauth_token_repo = oauth_token_repo

    @property
    def _providers(self) -> dict[str, EmailProviderInterface]:
        providers: dict[str, EmailProviderInterface] = {"ses": SESProvider()}
        if self._oauth_token_repo:
            providers["gmail"] = GmailProvider(self._oauth_token_repo)
        return providers

    async def create_email_job(
        self,
        *,
        organization_id: str,
        created_by: str,
        payload: dict[str, Any],
        provider: str,
        job_type: EmailJobType,
        scheduled_for: datetime | None = None,
    ) -> dict:
        job = await self.email_repo.create(
            {
                "organization_id": organization_id,
                "created_by": created_by,
                "payload": payload,
                "provider": provider,
                "type": job_type,
                "status": EmailJobStatus.PENDING,
                "retry_count": 0,
                "scheduled_for": scheduled_for,
            }
        )
        queue_result = await self.queue_service.publish_email_job(
            email_job_id=job["id"],
            organization_id=organization_id,
        )
        settings = get_settings()
        queue_configured = bool(str(settings.SQS_QUEUE_URL).strip())

        if queue_result["queued"]:
            job = await self.email_repo.update_by_id(
                item_id=job["id"],
                organization_id=organization_id,
                payload={"status": EmailJobStatus.QUEUED},
            ) or job
            # In local development, dispatch immediately even when SQS is configured
            # so emails are delivered without requiring a separate worker process.
            if settings.APP_ENV == Environment.LOCAL and not self._is_scheduled_for_future(job):
                try:
                    await self.dispatch_email_job(job=job)
                    refreshed = await self.email_repo.get_by_id(
                        item_id=job["id"],
                        organization_id=organization_id,
                    )
                    if refreshed is not None:
                        job = refreshed
                except Exception as exc:  # noqa: BLE001
                    logger.exception("Local immediate dispatch failed for email job %s: %s", job.get("id"), exc)
                    failed = await self.email_repo.update_by_id(
                        item_id=job["id"],
                        organization_id=organization_id,
                        payload={
                            "status": EmailJobStatus.FAILED,
                            "error_message": str(exc),
                        },
                    )
                    if failed is not None:
                        job = failed
        else:
            queue_reason = str(queue_result.get("reason") or "queue publish failed")

            # When queue infrastructure exists but publish failed, never leave the
            # job silently pending. Attempt immediate dispatch for non-scheduled
            # jobs, otherwise fail fast so caller can retry.
            if queue_configured and queue_reason != "SQS_QUEUE_URL not configured":
                if not self._is_scheduled_for_future(job):
                    try:
                        await self.dispatch_email_job(job=job)
                        refreshed = await self.email_repo.get_by_id(
                            item_id=job["id"],
                            organization_id=organization_id,
                        )
                        if refreshed is not None:
                            return refreshed
                    except Exception as exc:  # noqa: BLE001
                        queue_reason = f"{queue_reason}; immediate fallback failed: {exc}"

                failed = await self.email_repo.update_by_id(
                    item_id=job["id"],
                    organization_id=organization_id,
                    payload={
                        "status": EmailJobStatus.FAILED,
                        "error_message": queue_reason,
                    },
                )
                if failed is not None:
                    job = failed
                raise RuntimeError(f"Could not queue email job: {queue_reason}")

            should_dispatch_now = settings.APP_ENV == Environment.LOCAL or not queue_configured
            if should_dispatch_now and not self._is_scheduled_for_future(job):
                try:
                    await self.dispatch_email_job(job=job)
                    refreshed = await self.email_repo.get_by_id(
                        item_id=job["id"],
                        organization_id=organization_id,
                    )
                    if refreshed is not None:
                        job = refreshed
                except Exception as exc:  # noqa: BLE001
                    logger.exception("Immediate dispatch failed for email job %s: %s", job.get("id"), exc)
                    failed = await self.email_repo.update_by_id(
                        item_id=job["id"],
                        organization_id=organization_id,
                        payload={
                            "status": EmailJobStatus.FAILED,
                            "error_message": str(exc),
                        },
                    )
                    if failed is not None:
                        job = failed
        return job

    @staticmethod
    def _is_scheduled_for_future(job: dict[str, Any]) -> bool:
        scheduled_for = job.get("scheduled_for")
        if not scheduled_for:
            return False
        if isinstance(scheduled_for, str):
            try:
                scheduled_for = datetime.fromisoformat(scheduled_for)
            except ValueError:
                return False
        if scheduled_for.tzinfo is None:
            scheduled_for = scheduled_for.replace(tzinfo=UTC)
        return scheduled_for > _utc_now()

    async def send_system_email(
        self,
        *,
        organization_id: str,
        created_by: str,
        payload: dict[str, Any],
        provider: str = "ses",
        scheduled_for: datetime | None = None,
    ) -> dict:
        return await self.create_email_job(
            organization_id=organization_id,
            created_by=created_by,
            payload=payload,
            provider=provider,
            job_type=EmailJobType.SYSTEM,
            scheduled_for=scheduled_for,
        )

    async def send_user_email(
        self,
        *,
        organization_id: str,
        created_by: str,
        payload: dict[str, Any],
        provider: str = "gmail",
        scheduled_for: datetime | None = None,
    ) -> dict:
        return await self.create_email_job(
            organization_id=organization_id,
            created_by=created_by,
            payload=payload,
            provider=provider,
            job_type=EmailJobType.USER,
            scheduled_for=scheduled_for,
        )

    async def dispatch_email_job(self, *, job: dict[str, Any]) -> dict[str, Any]:
        """Dispatch a single email job. Called by EmailQueueWorker."""
        provider_name = str(job.get("provider", "ses")).lower()
        providers = self._providers
        provider = providers.get(provider_name)
        if provider is None:
            raise ValueError(f"Unsupported provider: {provider_name}")

        result = await provider.send(job["payload"])
        await self.email_repo.update_by_id(
            item_id=job["id"],
            organization_id=job["organization_id"],
            payload={"status": EmailJobStatus.SENT, "provider_response": result},
        )
        return result
