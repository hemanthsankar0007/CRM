from __future__ import annotations

from datetime import UTC, datetime

from fastapi import HTTPException, status

from app.core.constants import DealStage, UserRole
from app.events.deal_events import handle_deal_stage_changed
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.schemas.deal_schema import DealCreate, DealStageUpdate, DealUpdate
from app.services.activity_service import ActivityService
from app.services.automation_service import AutomationService
from app.services.notification_service import NotificationService
from app.utils.helpers import apply_audit_fields


class DealService:
    def __init__(
        self,
        deal_repo: DealRepository,
        notification_service: NotificationService,
        activity_service: ActivityService,
        automation_service: AutomationService | None = None,
        customer_repo: CustomerRepository | None = None,
    ) -> None:
        self.deal_repo = deal_repo
        self.notification_service = notification_service
        self.activity_service = activity_service
        self.automation_service = automation_service
        self.customer_repo = customer_repo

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

    def _visibility_filters(self, *, role: UserRole, actor_id: str, customer_ids: set[str] | None = None) -> dict:
        if role == UserRole.ADMIN:
            return {}
        or_filters: list[dict] = [
            {"owner_id": actor_id},
            {"created_by": actor_id},
            {"member_ids": actor_id},
        ]
        if customer_ids:
            or_filters.append({"customer_id": {"$in": list(customer_ids)}})
        return {"$or": or_filters}

    def _ensure_access(
        self,
        *,
        deal: dict,
        role: UserRole,
        actor_id: str,
        customer_ids: set[str] | None = None,
    ) -> None:
        if role == UserRole.ADMIN:
            return
        is_owner = deal.get("owner_id") == actor_id
        is_creator = deal.get("created_by") == actor_id
        is_member = actor_id in set(deal.get("member_ids") or [])
        customer_id = str(deal.get("customer_id") or "")
        has_customer_access = bool(customer_id and customer_ids and customer_id in customer_ids)
        if not (is_owner or is_creator or is_member or has_customer_access):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deal not found")

    async def _participant_user_ids(self, *, deal: dict, organization_id: str) -> list[str]:
        participants: set[str] = set()
        for user_id in [deal.get("owner_id"), deal.get("created_by"), *(deal.get("member_ids") or [])]:
            if user_id:
                participants.add(str(user_id))

        customer_id = str(deal.get("customer_id") or "")
        if customer_id and self.customer_repo is not None:
            customer = await self.customer_repo.get_by_id(item_id=customer_id, organization_id=organization_id)
            if customer and customer.get("owner_id"):
                participants.add(str(customer["owner_id"]))
        return [uid for uid in participants if uid]

    async def create_deal(self, *, organization_id: str, actor_id: str, payload: DealCreate) -> dict:
        payload_data = payload.model_dump(mode="json")
        if not payload_data.get("owner_id"):
            payload_data["owner_id"] = actor_id
        payload_data["member_ids"] = list(dict.fromkeys(payload_data.get("member_ids") or []))
        if payload_data["owner_id"] and payload_data["owner_id"] not in payload_data["member_ids"]:
            payload_data["member_ids"].append(payload_data["owner_id"])
        payload_data.setdefault("stage_entered_at", datetime.now(UTC).date().isoformat())
        payload_data.setdefault("lost_reason", None)
        payload_data.setdefault("metadata", {})

        doc = apply_audit_fields(
            payload_data,
            organization_id=organization_id,
            created_by=actor_id,
        )
        created = await self.deal_repo.create(doc)
        return created

    async def list_deals(self, *, organization_id: str, actor_id: str, role: UserRole) -> list[dict]:
        customer_ids = await self._owned_customer_ids(organization_id=organization_id, actor_id=actor_id)
        filters = self._visibility_filters(role=role, actor_id=actor_id, customer_ids=customer_ids)
        return await self.deal_repo.list(organization_id=organization_id, filters=filters)

    async def get_deal(self, *, deal_id: str, organization_id: str, actor_id: str, role: UserRole) -> dict:
        deal = await self.deal_repo.get_by_id(item_id=deal_id, organization_id=organization_id)
        if deal is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deal not found")
        customer_ids = await self._owned_customer_ids(organization_id=organization_id, actor_id=actor_id)
        self._ensure_access(deal=deal, role=role, actor_id=actor_id, customer_ids=customer_ids)
        return deal

    async def update_deal(
        self,
        *,
        deal_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
        payload: DealUpdate,
    ) -> dict:
        await self.get_deal(
            deal_id=deal_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        updated = await self.deal_repo.update_by_id(
            item_id=deal_id,
            organization_id=organization_id,
            payload=payload.model_dump(mode="json", exclude_unset=True),
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deal not found")
        return updated

    async def update_stage(
        self,
        *,
        deal_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
        payload: DealStageUpdate,
    ) -> dict:
        current = await self.get_deal(
            deal_id=deal_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        previous_stage = current["stage"]

        update_payload = {
            "stage": payload.stage.value,
            "lost_reason": payload.lost_reason if payload.stage == DealStage.CLOSED_LOST else None,
            "stage_entered_at": datetime.now(UTC).date().isoformat(),
        }
        updated = await self.deal_repo.update_by_id(
            item_id=deal_id,
            organization_id=organization_id,
            payload=update_payload,
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deal not found")

        participant_user_ids = await self._participant_user_ids(
            deal=updated,
            organization_id=organization_id,
        )

        await handle_deal_stage_changed(
            deal=updated,
            previous_stage=previous_stage,
            actor_id=actor_id,
            organization_id=organization_id,
            notification_service=self.notification_service,
            activity_service=self.activity_service,
            participant_user_ids=participant_user_ids,
        )
        customer_id = updated.get("customer_id")
        if customer_id and self.automation_service is not None:
            from app.core.constants import AutomationTrigger

            await self.automation_service.trigger_for_customer(
                organization_id=organization_id,
                trigger=AutomationTrigger.DEAL_STAGE_CHANGED,
                customer_id=customer_id,
                created_by=actor_id,
            )
            current_stage = str(updated.get("stage") or "")
            if current_stage == DealStage.CLOSED_WON.value:
                await self.automation_service.trigger_for_customer(
                    organization_id=organization_id,
                    trigger=AutomationTrigger.DEAL_WON,
                    customer_id=customer_id,
                    created_by=actor_id,
                )
            if current_stage == DealStage.CLOSED_LOST.value:
                await self.automation_service.trigger_for_customer(
                    organization_id=organization_id,
                    trigger=AutomationTrigger.DEAL_LOST,
                    customer_id=customer_id,
                    created_by=actor_id,
                )
        return updated

    async def delete_deal(self, *, deal_id: str, organization_id: str) -> None:
        deleted = await self.deal_repo.delete_by_id(item_id=deal_id, organization_id=organization_id)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deal not found")
