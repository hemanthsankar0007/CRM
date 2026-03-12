from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from app.core.config import get_settings
from app.core.constants import Environment
from app.repositories.task_repo import TaskRepository
from app.repositories.user_repo import UserRepository
from app.services.email_service import EmailService
from app.services.notification_service import NotificationService
from app.utils.email_templates import due_soon_tasks_template


class SchedulerService:
    def __init__(
        self,
        task_repo: TaskRepository,
        email_service: EmailService,
        user_repo: UserRepository | None = None,
    ) -> None:
        self.task_repo = task_repo
        self.email_service = email_service
        self.user_repo = user_repo

    async def run_overdue_task_scan(self, *, organization_id: str, actor_id: str) -> dict:
        overdue = await self.task_repo.list_overdue(organization_id=organization_id, as_of=date.today())
        if not overdue:
            return {"overdue_count": 0, "email_job_id": None}

        notification_service = NotificationService(
            email_service=self.email_service,
            user_repo=self.user_repo,
        )
        result = await notification_service.notify_overdue_tasks(
            organization_id=organization_id,
            actor_id=actor_id,
            recipient_emails=[],  # resolved automatically via user_repo
            overdue_count=len(overdue),
        )
        if isinstance(result, dict) and result.get("id"):
            await self._dispatch_immediately_if_local(result)
        email_job_id = result.get("id") if isinstance(result, dict) else None
        return {"overdue_count": len(overdue), "email_job_id": email_job_id}

    async def _dispatch_immediately_if_local(self, job: dict) -> None:
        if str(job.get("status") or "").lower() == "sent":
            return
        settings = get_settings()
        should_dispatch_now = settings.APP_ENV == Environment.LOCAL or not str(settings.SQS_QUEUE_URL).strip()
        if not should_dispatch_now:
            return
        try:
            await self.email_service.dispatch_email_job(job=job)
        except Exception:  # noqa: BLE001
            return

    async def run_due_soon_task_scan(
        self,
        *,
        organization_id: str,
        actor_id: str,
        days_ahead: int = 1,
    ) -> dict:
        start = date.today()
        end = start + timedelta(days=max(0, days_ahead))
        upcoming = await self.task_repo.list_due_between(
            organization_id=organization_id,
            start_date=start,
            end_date=end,
        )
        if not upcoming:
            return {"due_soon_count": 0, "email_jobs": 0}

        recipient_tasks: dict[str, list[dict]] = defaultdict(list)
        if self.user_repo is not None:
            for task in upcoming:
                assigned_to = str(task.get("assigned_to") or "")
                if not assigned_to:
                    continue
                user = await self.user_repo.get_by_id(user_id=assigned_to, organization_id=organization_id)
                if user and user.get("is_active", True) and user.get("email"):
                    recipient_tasks[str(user["email"]).lower()].append(task)

            if not recipient_tasks:
                admins = await self.user_repo.list_admins(organization_id=organization_id)
                for admin in admins:
                    email = str(admin.get("email") or "").lower()
                    if email:
                        recipient_tasks[email] = list(upcoming)

        if not recipient_tasks:
            return {"due_soon_count": len(upcoming), "email_jobs": 0}

        jobs_count = 0
        for recipient_email, tasks in recipient_tasks.items():
            payload = due_soon_tasks_template(
                recipient_email=recipient_email,
                tasks=tasks,
                days_ahead=days_ahead,
            )
            job = await self.email_service.send_system_email(
                organization_id=organization_id,
                created_by=actor_id,
                payload=payload,
                provider="ses",
            )
            jobs_count += 1
            await self._dispatch_immediately_if_local(job)

        return {
            "due_soon_count": len(upcoming),
            "email_jobs": jobs_count,
            "days_ahead": days_ahead,
        }


