from __future__ import annotations

from datetime import date

from fastapi import HTTPException, status

from app.core.constants import UserRole
from app.events.task_events import handle_task_created, handle_task_escalated
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.repositories.task_repo import TaskRepository
from app.schemas.task_schema import TaskCreate, TaskUpdate
from app.services.activity_service import ActivityService
from app.services.notification_service import NotificationService
from app.utils.helpers import apply_audit_fields


class TaskService:
    def __init__(
        self,
        task_repo: TaskRepository,
        activity_service: ActivityService,
        notification_service: NotificationService,
        customer_repo: CustomerRepository | None = None,
        deal_repo: DealRepository | None = None,
    ) -> None:
        self.task_repo = task_repo
        self.activity_service = activity_service
        self.notification_service = notification_service
        self.customer_repo = customer_repo
        self.deal_repo = deal_repo

    async def _owned_customer_ids(self, *, organization_id: str, actor_id: str) -> set[str]:
        if self.customer_repo is None:
            return set()
        customers = await self.customer_repo.list(
            organization_id=organization_id,
            filters={
                "$or": [
                    {"owner_id": actor_id},
                    {"created_by": actor_id},
                ]
            },
        )
        return {str(customer.get("id")) for customer in customers if customer.get("id")}

    async def _visible_deal_ids(self, *, organization_id: str, actor_id: str) -> set[str]:
        if self.deal_repo is None:
            return set()
        deals = await self.deal_repo.list(
            organization_id=organization_id,
            filters={
                "$or": [
                    {"owner_id": actor_id},
                    {"created_by": actor_id},
                    {"member_ids": actor_id},
                ]
            },
        )
        return {str(deal.get("id")) for deal in deals if deal.get("id")}

    def _visibility_filters(
        self,
        *,
        role: UserRole,
        actor_id: str,
        customer_ids: set[str],
        deal_ids: set[str],
    ) -> dict:
        if role == UserRole.ADMIN:
            return {}
        or_filters: list[dict] = [
            {"assigned_to": actor_id},
            {"created_by": actor_id},
        ]
        if customer_ids:
            or_filters.append({"customer_id": {"$in": list(customer_ids)}})
        if deal_ids:
            or_filters.append({"deal_id": {"$in": list(deal_ids)}})
        return {"$or": or_filters}

    def _ensure_access(
        self,
        *,
        task: dict,
        role: UserRole,
        actor_id: str,
        customer_ids: set[str],
        deal_ids: set[str],
    ) -> None:
        if role == UserRole.ADMIN:
            return
        direct_access = task.get("assigned_to") == actor_id or task.get("created_by") == actor_id
        customer_access = str(task.get("customer_id") or "") in customer_ids
        deal_access = str(task.get("deal_id") or "") in deal_ids
        if not (direct_access or customer_access or deal_access):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")

    async def create_task(self, *, organization_id: str, actor_id: str, payload: TaskCreate) -> dict:
        payload_data = payload.model_dump(mode="json")
        payload_data.setdefault("status", "open")
        payload_data.setdefault("escalated", False)

        doc = apply_audit_fields(
            payload_data,
            organization_id=organization_id,
            created_by=actor_id,
        )
        task = await self.task_repo.create(doc)
        await handle_task_created(
            task=task,
            actor_id=actor_id,
            organization_id=organization_id,
            activity_service=self.activity_service,
        )
        await self._notify_task_assigned(
            organization_id=organization_id,
            actor_id=actor_id,
            task=task,
        )
        return task

    async def list_tasks(self, *, organization_id: str, actor_id: str, role: UserRole) -> list[dict]:
        customer_ids = await self._owned_customer_ids(organization_id=organization_id, actor_id=actor_id)
        deal_ids = await self._visible_deal_ids(organization_id=organization_id, actor_id=actor_id)
        filters = self._visibility_filters(
            role=role,
            actor_id=actor_id,
            customer_ids=customer_ids,
            deal_ids=deal_ids,
        )
        return await self.task_repo.list(organization_id=organization_id, filters=filters)

    async def get_task(self, *, task_id: str, organization_id: str, actor_id: str, role: UserRole) -> dict:
        task = await self.task_repo.get_by_id(item_id=task_id, organization_id=organization_id)
        if task is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
        customer_ids = await self._owned_customer_ids(organization_id=organization_id, actor_id=actor_id)
        deal_ids = await self._visible_deal_ids(organization_id=organization_id, actor_id=actor_id)
        self._ensure_access(
            task=task,
            role=role,
            actor_id=actor_id,
            customer_ids=customer_ids,
            deal_ids=deal_ids,
        )
        return task

    async def update_task(
        self,
        *,
        task_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
        payload: TaskUpdate,
    ) -> dict:
        existing = await self.get_task(
            task_id=task_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )

        updated = await self.task_repo.update_by_id(
            item_id=task_id,
            organization_id=organization_id,
            payload=payload.model_dump(mode="json", exclude_unset=True),
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")

        previous_assignee = str(existing.get("assigned_to") or "")
        current_assignee = str(updated.get("assigned_to") or "")
        if current_assignee and current_assignee != previous_assignee:
            await self._notify_task_assigned(
                organization_id=organization_id,
                actor_id=actor_id,
                task=updated,
            )
        return updated

    async def delete_task(self, *, task_id: str, organization_id: str, actor_id: str, role: UserRole) -> None:
        await self.get_task(task_id=task_id, organization_id=organization_id, actor_id=actor_id, role=role)
        deleted = await self.task_repo.delete_by_id(item_id=task_id, organization_id=organization_id)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")

    async def escalate_overdue_tasks(
        self,
        *,
        organization_id: str,
        actor_id: str,
        overdue_threshold_days: int = 2,
    ) -> list[dict]:
        today = date.today()
        overdue = await self.task_repo.list_overdue(organization_id=organization_id, as_of=today)
        escalated: list[dict] = []
        for task in overdue:
            due_date = task["due_date"]
            if isinstance(due_date, str):
                due_date = date.fromisoformat(due_date)
            age = (today - due_date).days
            if age <= overdue_threshold_days or task.get("escalated"):
                continue

            updated = await self.task_repo.update_by_id(
                item_id=task["id"],
                organization_id=organization_id,
                payload={"escalated": True},
            )
            if updated is None:
                continue
            escalated.append(updated)
            await handle_task_escalated(
                task=updated,
                actor_id=actor_id,
                organization_id=organization_id,
                activity_service=self.activity_service,
                notification_service=self.notification_service,
            )
        return escalated

    async def _notify_task_assigned(
        self,
        *,
        organization_id: str,
        actor_id: str,
        task: dict,
    ) -> None:
        assigned_to = str(task.get("assigned_to") or "")
        if not assigned_to:
            return
        try:
            await self.notification_service.notify_task_assigned(
                organization_id=organization_id,
                actor_id=actor_id,
                assignee_user_id=assigned_to,
                task_id=str(task.get("id") or ""),
                task_title=str(task.get("title") or "Task"),
                due_date=str(task.get("due_date") or ""),
                priority=str(task.get("priority") or "medium"),
                task_type=str(task.get("task_type") or "follow_up"),
            )
        except Exception:  # noqa: BLE001
            # Task assignment should not fail API writes if email dispatch has an issue.
            return
