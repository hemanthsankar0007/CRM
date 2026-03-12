from __future__ import annotations

from fastapi import HTTPException, status

from app.core.constants import ActivityType, AutomationTrigger, UserRole
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.repositories.support_repo import SupportRepository
from app.repositories.task_repo import TaskRepository
from app.schemas.customer_schema import CustomerCreate, CustomerUpdate
from app.services.activity_service import ActivityService
from app.services.automation_service import AutomationService
from app.services.notification_service import NotificationService
from app.utils.helpers import apply_audit_fields, utc_now


class CustomerService:
    def __init__(
        self,
        customer_repo: CustomerRepository,
        activity_service: ActivityService,
        notification_service: NotificationService | None = None,
        automation_service: AutomationService | None = None,
        deal_repo: DealRepository | None = None,
        task_repo: TaskRepository | None = None,
        support_repo: SupportRepository | None = None,
    ) -> None:
        self.customer_repo = customer_repo
        self.activity_service = activity_service
        self.notification_service = notification_service
        self.automation_service = automation_service
        self.deal_repo = deal_repo
        self.task_repo = task_repo
        self.support_repo = support_repo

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

    async def _visible_customer_ids_from_tasks(self, *, organization_id: str, actor_id: str) -> set[str]:
        if self.task_repo is None:
            return set()
        tasks = await self.task_repo.list(
            organization_id=organization_id,
            filters={
                "$or": [
                    {"assigned_to": actor_id},
                    {"created_by": actor_id},
                ]
            },
        )
        return {str(task.get("customer_id")) for task in tasks if task.get("customer_id")}

    async def _visible_customer_ids_from_support(self, *, organization_id: str, actor_id: str) -> set[str]:
        if self.support_repo is None:
            return set()
        cases = await self.support_repo.list(
            organization_id=organization_id,
            filters={
                "$or": [
                    {"owner_id": actor_id},
                    {"created_by": actor_id},
                ]
            },
        )
        return {str(case.get("customer_id")) for case in cases if case.get("customer_id")}

    async def _visible_customer_ids(self, *, organization_id: str, actor_id: str, role: UserRole) -> set[str]:
        if role == UserRole.ADMIN:
            customers = await self.customer_repo.list(organization_id=organization_id)
            return {str(customer.get("id")) for customer in customers if customer.get("id")}

        all_customers = await self.customer_repo.list(organization_id=organization_id)
        visible_deal_ids = await self._visible_deal_ids(organization_id=organization_id, actor_id=actor_id)
        task_customer_ids = await self._visible_customer_ids_from_tasks(
            organization_id=organization_id,
            actor_id=actor_id,
        )
        support_customer_ids = await self._visible_customer_ids_from_support(
            organization_id=organization_id,
            actor_id=actor_id,
        )

        visible_ids: set[str] = set()
        for customer in all_customers:
            customer_id = str(customer.get("id") or "")
            if not customer_id:
                continue
            direct_access = customer.get("owner_id") == actor_id or customer.get("created_by") == actor_id
            deal_access = bool(set(customer.get("deal_ids") or []) & visible_deal_ids)
            task_access = customer_id in task_customer_ids
            support_access = customer_id in support_customer_ids
            if direct_access or deal_access or task_access or support_access:
                visible_ids.add(customer_id)
        return visible_ids

    def _ensure_access(
        self,
        *,
        customer: dict,
        role: UserRole,
        actor_id: str,
        visible_customer_ids: set[str] | None = None,
    ) -> None:
        if role == UserRole.ADMIN:
            return
        is_owner = customer.get("owner_id") == actor_id
        is_creator = customer.get("created_by") == actor_id
        is_visible = bool(visible_customer_ids and str(customer.get("id") or "") in visible_customer_ids)
        if not (is_owner or is_creator or is_visible):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")

    async def _notify_owner(
        self,
        *,
        organization_id: str,
        actor_id: str,
        owner_id: str | None,
        customer_id: str,
        title: str,
        message: str,
        metadata: dict | None = None,
    ) -> None:
        if self.notification_service is None:
            return
        if not owner_id:
            return
        await self.notification_service.create_in_app_notification(
            organization_id=organization_id,
            user_id=owner_id,
            created_by=actor_id,
            title=title,
            message=message,
            kind="info",
            actor_id=actor_id,
            entity_type="customer",
            entity_id=customer_id,
            metadata=metadata or {},
        )

    async def create_customer(
        self,
        *,
        organization_id: str,
        actor_id: str,
        payload: CustomerCreate,
    ) -> dict:
        payload_data = payload.model_dump(mode="json")
        if not payload_data.get("owner_id"):
            payload_data["owner_id"] = actor_id

        doc = apply_audit_fields(
            payload_data,
            organization_id=organization_id,
            created_by=actor_id,
        )
        created = await self.customer_repo.create(doc)
        await self.activity_service.track(
            organization_id=organization_id,
            created_by=actor_id,
            actor_id=actor_id,
            entity_type="customer",
            entity_id=created["id"],
            activity_type=ActivityType.NOTE_CREATED,
            message="Customer created",
            metadata={"email": created["email"]},
        )
        if created.get("owner_id"):
            try:
                await self.notification_service.notify_lead_assigned(
                    organization_id=organization_id,
                    actor_id=actor_id,
                    owner_user_id=str(created.get("owner_id")),
                    lead_id=created["id"],
                    lead_name=f"{created.get('first_name', '')} {created.get('last_name', '')}".strip() or "Lead",
                    event="customer_assigned",
                )
            except Exception:  # noqa: BLE001
                pass
        if self.automation_service is not None:
            await self.automation_service.trigger_for_customer(
                organization_id=organization_id,
                trigger=AutomationTrigger.CUSTOMER_CREATED,
                customer_id=created["id"],
                created_by=actor_id,
            )
        return created

    async def list_customers(
        self,
        *,
        organization_id: str,
        actor_id: str,
        role: UserRole,
    ) -> list[dict]:
        if role == UserRole.ADMIN:
            return await self.customer_repo.list(organization_id=organization_id)
        visible_customer_ids = await self._visible_customer_ids(
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        if not visible_customer_ids:
            return []
        all_customers = await self.customer_repo.list(organization_id=organization_id)
        return [customer for customer in all_customers if str(customer.get("id") or "") in visible_customer_ids]

    async def get_customer(
        self,
        *,
        customer_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
    ) -> dict:
        customer = await self.customer_repo.get_by_id(item_id=customer_id, organization_id=organization_id)
        if customer is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")
        visible_customer_ids = await self._visible_customer_ids(
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        self._ensure_access(
            customer=customer,
            role=role,
            actor_id=actor_id,
            visible_customer_ids=visible_customer_ids,
        )
        return customer

    async def update_customer(
        self,
        *,
        customer_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
        payload: CustomerUpdate,
    ) -> dict:
        existing = await self.get_customer(
            customer_id=customer_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        payload_data = payload.model_dump(mode="json", exclude_unset=True)
        updated = await self.customer_repo.update_by_id(
            item_id=customer_id,
            organization_id=organization_id,
            payload=payload_data,
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")
        await self.activity_service.track(
            organization_id=organization_id,
            created_by=actor_id,
            actor_id=actor_id,
            entity_type="customer",
            entity_id=customer_id,
            activity_type=ActivityType.NOTE_CREATED,
            message="Customer updated",
            metadata={"updated_fields": sorted(payload_data.keys())},
        )
        owner_id = updated.get("owner_id") or existing.get("owner_id")
        await self._notify_owner(
            organization_id=organization_id,
            actor_id=actor_id,
            owner_id=owner_id,
            customer_id=customer_id,
            title="Lead updated",
            message=(
                f"{(updated.get('first_name') or 'Lead')} "
                f"{str(updated.get('last_name') or '').strip()} was updated."
            ),
            metadata={"event": "customer_updated", "updated_fields": sorted(payload_data.keys())},
        )
        previous_owner = str(existing.get("owner_id") or "")
        current_owner = str(updated.get("owner_id") or "")
        if current_owner and current_owner != previous_owner and self.notification_service is not None:
            try:
                await self.notification_service.notify_lead_assigned(
                    organization_id=organization_id,
                    actor_id=actor_id,
                    owner_user_id=current_owner,
                    lead_id=customer_id,
                    lead_name=f"{updated.get('first_name', '')} {updated.get('last_name', '')}".strip() or "Lead",
                    event="customer_reassigned",
                )
            except Exception:  # noqa: BLE001
                pass
        return updated

    async def add_note(
        self,
        *,
        customer_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
        note_text: str,
    ) -> dict:
        customer = await self.get_customer(
            customer_id=customer_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        notes = customer.get("notes", [])
        notes.insert(
            0,
            {
                "id": f"note_{utc_now().timestamp()}",
                "text": note_text,
                "author_id": actor_id,
                "created_at": utc_now(),
            },
        )
        updated = await self.customer_repo.update_by_id(
            item_id=customer_id,
            organization_id=organization_id,
            payload={"notes": notes},
        )
        assert updated is not None
        await self.activity_service.track(
            organization_id=organization_id,
            created_by=actor_id,
            actor_id=actor_id,
            entity_type="customer",
            entity_id=customer_id,
            activity_type=ActivityType.NOTE_CREATED,
            message="Customer note created",
            metadata={"note": note_text[:120]},
        )
        await self._notify_owner(
            organization_id=organization_id,
            actor_id=actor_id,
            owner_id=customer.get("owner_id"),
            customer_id=customer_id,
            title="New note on your lead",
            message=(
                f"A note was added to {(customer.get('first_name') or 'lead')} "
                f"{str(customer.get('last_name') or '').strip()}."
            ),
            metadata={"event": "customer_note_added"},
        )
        return updated

    async def delete_customer(self, *, customer_id: str, organization_id: str) -> None:
        deleted = await self.customer_repo.delete_by_id(item_id=customer_id, organization_id=organization_id)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")
