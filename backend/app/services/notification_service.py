from __future__ import annotations

import logging

from app.core.config import get_settings
from app.core.constants import ActivityType, EmailJobStatus, Environment
from app.repositories.notification_repo import NotificationRepository
from app.repositories.user_repo import UserRepository
from app.services.email_service import EmailService
from app.utils.helpers import apply_audit_fields
from app.utils.email_templates import (
    deal_stage_changed_template,
    deal_won_template,
    lead_assignment_template,
    overdue_task_template,
    task_assignment_template,
)

logger = logging.getLogger(__name__)


class NotificationService:
    def __init__(
        self,
        email_service: EmailService | None = None,
        user_repo: UserRepository | None = None,
        notification_repo: NotificationRepository | None = None,
    ) -> None:
        self.email_service = email_service
        self.user_repo = user_repo
        self.notification_repo = notification_repo

    async def _get_active_user(self, *, organization_id: str, user_id: str) -> dict | None:
        if self.user_repo is None:
            return None
        user = await self.user_repo.get_by_id(user_id=user_id, organization_id=organization_id)
        if not user or not user.get("is_active", True):
            return None
        return user

    async def _resolve_recipients(
        self, *, organization_id: str, recipient_emails: list[str]
    ) -> list[str]:
        """Return ``recipient_emails`` if non-empty; otherwise fall back to all
        active admin users in the organisation fetched from the DB."""
        if recipient_emails:
            return recipient_emails
        if self.user_repo is None:
            logger.warning(
                "NotificationService: recipient_emails is empty and no user_repo provided — no email will be sent."
            )
            return []
        try:
            admins = await self.user_repo.list_admins(organization_id=organization_id)
            emails = [u["email"] for u in admins if u.get("email") and u.get("is_active", True)]
            if not emails:
                logger.warning(
                    "NotificationService: no active admin emails found for org %s", organization_id
                )
            return emails
        except Exception as exc:  # noqa: BLE001
            logger.exception("Could not fetch admin recipients for org %s: %s", organization_id, exc)
            return []

    async def _resolve_in_app_recipient_ids(
        self,
        *,
        organization_id: str,
        exclude_user_ids: set[str] | None = None,
    ) -> list[str]:
        if self.user_repo is None:
            return []
        exclude = exclude_user_ids or set()
        users = await self.user_repo.list(
            organization_id=organization_id,
            filters={"is_active": True},
        )
        return [
            user["id"]
            for user in users
            if user.get("id") and user["id"] not in exclude
        ]

    async def create_in_app_notification(
        self,
        *,
        organization_id: str,
        user_id: str,
        created_by: str,
        title: str,
        message: str,
        kind: str = "info",
        actor_id: str | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        metadata: dict | None = None,
    ) -> dict | None:
        if self.notification_repo is None:
            return None

        payload = apply_audit_fields(
            {
                "user_id": user_id,
                "title": title,
                "message": message,
                "kind": kind,
                "is_read": False,
                "read_at": None,
                "actor_id": actor_id,
                "entity_type": entity_type,
                "entity_id": entity_id,
                "metadata": metadata or {},
            },
            organization_id=organization_id,
            created_by=created_by,
        )
        return await self.notification_repo.create(payload)

    async def fanout_in_app_notification(
        self,
        *,
        organization_id: str,
        created_by: str,
        title: str,
        message: str,
        kind: str = "info",
        actor_id: str | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        metadata: dict | None = None,
        recipient_user_ids: list[str] | None = None,
        exclude_user_ids: set[str] | None = None,
    ) -> int:
        if self.notification_repo is None:
            return 0

        recipients = recipient_user_ids
        if recipients is None:
            recipients = await self._resolve_in_app_recipient_ids(
                organization_id=organization_id,
                exclude_user_ids=exclude_user_ids,
            )
        if not recipients:
            return 0

        count = 0
        for recipient_id in recipients:
            await self.create_in_app_notification(
                organization_id=organization_id,
                user_id=recipient_id,
                created_by=created_by,
                title=title,
                message=message,
                kind=kind,
                actor_id=actor_id,
                entity_type=entity_type,
                entity_id=entity_id,
                metadata=metadata,
            )
            count += 1
        return count

    async def notify_activity_event(
        self,
        *,
        organization_id: str,
        actor_id: str,
        activity: dict,
    ) -> int:
        activity_type_raw = str(activity.get("activity_type") or "")
        entity_type = activity.get("entity_type")
        entity_id = activity.get("entity_id")
        metadata = activity.get("metadata") or {}
        message = str(activity.get("message") or "Workspace activity updated")

        title = {
            "deal": "Deal update",
            "customer": "Lead update",
            "task": "Task update",
            "email_job": "Email update",
            "support": "Support update",
            "automation": "Automation update",
        }.get(str(entity_type), "Workspace update")

        kind = "info"
        if activity_type_raw == ActivityType.TASK_OVERDUE.value:
            kind = "warning"
        if activity_type_raw == ActivityType.DEAL_STAGE_CHANGED.value:
            current_stage = str(metadata.get("current_stage") or "")
            kind = "success" if current_stage == "closed_won" else "info"

        recipient_user_ids: list[str] = []
        recipient_user_ids.extend(
            [
                str(user_id)
                for user_id in (metadata.get("recipient_user_ids") or [])
                if user_id
            ]
        )
        recipient_user_ids.extend(
            [
                str(user_id)
                for user_id in (metadata.get("participant_user_ids") or [])
                if user_id
            ]
        )
        for key in ("owner_user_id", "assignee_user_id"):
            user_id = metadata.get(key)
            if user_id:
                recipient_user_ids.append(str(user_id))
        if entity_type == "user" and entity_id:
            recipient_user_ids.append(str(entity_id))

        # Activity notifications are opt-in via explicit recipients.
        # This prevents noisy org-wide fanout for every activity record.
        recipient_user_ids = [
            user_id
            for user_id in dict.fromkeys(recipient_user_ids)
            if user_id and user_id != actor_id
        ]

        try:
            return await self.fanout_in_app_notification(
                organization_id=organization_id,
                created_by=actor_id,
                title=title,
                message=message,
                kind=kind,
                actor_id=actor_id,
                entity_type=str(entity_type) if entity_type else None,
                entity_id=str(entity_id) if entity_id else None,
                metadata={"activity_type": activity_type_raw, **metadata},
                recipient_user_ids=recipient_user_ids,
            )
        except Exception as exc:  # noqa: BLE001
            logger.exception("Failed to fan out in-app activity notification: %s", exc)
            return 0

    async def notify_welcome(
        self,
        *,
        organization_id: str,
        user_id: str,
        created_by: str,
        user_name: str,
    ) -> dict | None:
        return await self.create_in_app_notification(
            organization_id=organization_id,
            user_id=user_id,
            created_by=created_by,
            title="Welcome to KlyroCRM",
            message=f"Welcome {user_name}. Your workspace is ready - start by adding a lead or creating a deal.",
            kind="success",
            actor_id=created_by,
            entity_type="user",
            entity_id=user_id,
            metadata={"type": "welcome"},
        )

    async def notify_deal_won(
        self,
        *,
        organization_id: str,
        actor_id: str,
        recipient_emails: list[str],
        deal_name: str,
        deal_value: float,
    ) -> dict:
        if self.email_service is None:
            return {"skipped": True, "reason": "email_service_not_configured"}
        to = await self._resolve_recipients(
            organization_id=organization_id, recipient_emails=recipient_emails
        )
        if not to:
            return {"skipped": True, "reason": "no_recipients"}
        payload = deal_won_template(
            recipient_emails=to,
            deal_name=deal_name,
            deal_value=deal_value,
        )
        return await self.email_service.send_system_email(
            organization_id=organization_id,
            created_by=actor_id,
            payload=payload,
        )

    async def notify_overdue_tasks(
        self,
        *,
        organization_id: str,
        actor_id: str,
        recipient_emails: list[str],
        overdue_count: int,
    ) -> dict:
        if self.email_service is None:
            return {"skipped": True, "reason": "email_service_not_configured"}
        to = await self._resolve_recipients(
            organization_id=organization_id, recipient_emails=recipient_emails
        )
        if not to:
            return {"skipped": True, "reason": "no_recipients"}
        payload = overdue_task_template(recipient_emails=to, overdue_count=overdue_count)
        return await self.email_service.send_system_email(
            organization_id=organization_id,
            created_by=actor_id,
            payload=payload,
        )

    async def _dispatch_immediately_if_local(self, job: dict) -> None:
        if self.email_service is None:
            return
        if str(job.get("status") or "").lower() == EmailJobStatus.SENT.value:
            return
        settings = get_settings()
        should_dispatch_now = settings.APP_ENV == Environment.LOCAL or not str(settings.SQS_QUEUE_URL).strip()
        if not should_dispatch_now:
            return
        try:
            await self.email_service.dispatch_email_job(job=job)
        except Exception as exc:  # noqa: BLE001
            logger.exception("Local email dispatch failed for job %s: %s", job.get("id"), exc)
            try:
                await self.email_service.email_repo.update_by_id(
                    item_id=str(job.get("id") or ""),
                    organization_id=str(job.get("organization_id") or ""),
                    payload={
                        "status": EmailJobStatus.FAILED,
                        "error_message": str(exc),
                    },
                )
            except Exception:  # noqa: BLE001
                logger.exception("Could not mark failed notification email job %s", job.get("id"))

    async def notify_task_assigned(
        self,
        *,
        organization_id: str,
        actor_id: str,
        assignee_user_id: str,
        task_id: str,
        task_title: str,
        due_date: str,
        priority: str,
        task_type: str,
    ) -> dict:
        if self.email_service is None or self.user_repo is None:
            return {"skipped": True, "reason": "notification_dependencies_missing"}

        assignee = await self.user_repo.get_by_id(user_id=assignee_user_id, organization_id=organization_id)
        if not assignee or not assignee.get("email") or not assignee.get("is_active", True):
            return {"skipped": True, "reason": "assignee_not_email_eligible"}

        actor = await self.user_repo.get_by_id(user_id=actor_id, organization_id=organization_id)
        assigned_by_name = str((actor or {}).get("full_name") or "A teammate")

        app_url = f"{str(get_settings().FRONTEND_URL).rstrip('/')}/tasks"
        payload = task_assignment_template(
            recipient_email=str(assignee["email"]),
            assignee_name=str(assignee.get("full_name") or ""),
            task_title=task_title,
            due_date=due_date,
            priority=priority,
            task_type=task_type,
            assigned_by_name=assigned_by_name,
            app_url=app_url,
        )

        job = await self.email_service.send_system_email(
            organization_id=organization_id,
            created_by=actor_id,
            payload=payload,
            provider="ses",
        )
        await self._dispatch_immediately_if_local(job)

        await self.create_in_app_notification(
            organization_id=organization_id,
            user_id=assignee_user_id,
            created_by=actor_id,
            title="Task assigned to you",
            message=f"{assigned_by_name} assigned: {task_title}",
            kind="info",
            actor_id=actor_id,
            entity_type="task",
            entity_id=task_id,
            metadata={
                "due_date": due_date,
                "priority": priority,
                "task_type": task_type,
            },
        )
        return job

    async def notify_lead_assigned(
        self,
        *,
        organization_id: str,
        actor_id: str,
        owner_user_id: str,
        lead_id: str,
        lead_name: str,
        event: str = "lead_assigned",
    ) -> dict:
        recipient = await self._get_active_user(organization_id=organization_id, user_id=owner_user_id)
        if recipient is None:
            return {"skipped": True, "reason": "recipient_not_active"}

        actor = await self._get_active_user(organization_id=organization_id, user_id=actor_id)
        actor_name = str((actor or {}).get("full_name") or "A teammate")

        await self.create_in_app_notification(
            organization_id=organization_id,
            user_id=owner_user_id,
            created_by=actor_id,
            title="Lead assigned to you",
            message=f"{actor_name} assigned lead {lead_name}.",
            kind="info",
            actor_id=actor_id,
            entity_type="customer",
            entity_id=lead_id,
            metadata={"event": event},
        )

        if self.email_service is None:
            return {"skipped": True, "reason": "email_service_not_configured"}

        payload = lead_assignment_template(
            recipient_email=str(recipient.get("email") or ""),
            assignee_name=str(recipient.get("full_name") or ""),
            lead_name=lead_name,
            assigned_by_name=actor_name,
            app_url=f"{str(get_settings().FRONTEND_URL).rstrip('/')}/prospects/{lead_id}",
        )
        job = await self.email_service.send_system_email(
            organization_id=organization_id,
            created_by=actor_id,
            payload=payload,
            provider="ses",
        )
        await self._dispatch_immediately_if_local(job)
        return job

    async def notify_deal_stage_changed(
        self,
        *,
        organization_id: str,
        actor_id: str,
        deal_id: str,
        deal_name: str,
        previous_stage: str,
        current_stage: str,
        participant_user_ids: list[str],
    ) -> dict:
        if self.user_repo is None:
            return {"skipped": True, "reason": "user_repo_not_configured"}

        participant_ids = [uid for uid in dict.fromkeys(participant_user_ids) if uid and uid != actor_id]
        if not participant_ids:
            return {"skipped": True, "reason": "no_participants"}

        actor = await self._get_active_user(organization_id=organization_id, user_id=actor_id)
        actor_name = str((actor or {}).get("full_name") or "A teammate")

        delivered_in_app = 0
        email_jobs = 0
        for participant_id in participant_ids:
            recipient = await self._get_active_user(organization_id=organization_id, user_id=participant_id)
            if recipient is None:
                continue

            await self.create_in_app_notification(
                organization_id=organization_id,
                user_id=participant_id,
                created_by=actor_id,
                title="Deal stage changed",
                message=f"{deal_name}: {previous_stage} -> {current_stage}",
                kind="info",
                actor_id=actor_id,
                entity_type="deal",
                entity_id=deal_id,
                metadata={
                    "event": "deal_stage_changed",
                    "previous_stage": previous_stage,
                    "current_stage": current_stage,
                },
            )
            delivered_in_app += 1

            if self.email_service is None or not recipient.get("email"):
                continue

            payload = deal_stage_changed_template(
                recipient_email=str(recipient["email"]),
                recipient_name=str(recipient.get("full_name") or ""),
                deal_name=deal_name,
                previous_stage=previous_stage,
                current_stage=current_stage,
                changed_by_name=actor_name,
                app_url=f"{str(get_settings().FRONTEND_URL).rstrip('/')}/opportunities?deal={deal_id}&view=table",
            )
            job = await self.email_service.send_system_email(
                organization_id=organization_id,
                created_by=actor_id,
                payload=payload,
                provider="ses",
            )
            await self._dispatch_immediately_if_local(job)
            email_jobs += 1

        return {"in_app": delivered_in_app, "email_jobs": email_jobs}
