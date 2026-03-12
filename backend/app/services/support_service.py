from __future__ import annotations

from fastapi import HTTPException, status

from app.core.constants import UserRole
from app.repositories.customer_repo import CustomerRepository
from app.repositories.support_repo import SupportRepository
from app.schemas.support_schema import SupportCaseCreate, SupportCaseUpdate
from app.utils.helpers import apply_audit_fields


class SupportService:
    def __init__(
        self,
        support_repo: SupportRepository,
        customer_repo: CustomerRepository | None = None,
    ) -> None:
        self.support_repo = support_repo
        self.customer_repo = customer_repo

    async def _visible_customer_ids(self, *, organization_id: str, actor_id: str) -> set[str]:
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

    def _ensure_access(
        self,
        *,
        support_case: dict,
        role: UserRole,
        actor_id: str,
        visible_customer_ids: set[str],
    ) -> None:
        if role == UserRole.ADMIN:
            return
        direct_access = support_case.get("owner_id") == actor_id or support_case.get("created_by") == actor_id
        customer_access = str(support_case.get("customer_id") or "") in visible_customer_ids
        if not (direct_access or customer_access):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Support case not found")

    async def create_case(self, *, organization_id: str, actor_id: str, payload: SupportCaseCreate) -> dict:
        payload_data = payload.model_dump(mode="json")
        payload_data.setdefault("status", "open")

        doc = apply_audit_fields(
            payload_data,
            organization_id=organization_id,
            created_by=actor_id,
        )
        return await self.support_repo.create(doc)

    async def list_cases(self, *, organization_id: str, actor_id: str, role: UserRole) -> list[dict]:
        if role == UserRole.ADMIN:
            return await self.support_repo.list(organization_id=organization_id)
        visible_customer_ids = await self._visible_customer_ids(organization_id=organization_id, actor_id=actor_id)
        return await self.support_repo.list(
            organization_id=organization_id,
            filters={
                "$or": [
                    {"owner_id": actor_id},
                    {"created_by": actor_id},
                    {"customer_id": {"$in": list(visible_customer_ids)}},
                ]
            },
        )

    async def update_case(
        self,
        *,
        case_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
        payload: SupportCaseUpdate,
    ) -> dict:
        existing = await self.support_repo.get_by_id(item_id=case_id, organization_id=organization_id)
        if existing is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Support case not found")
        visible_customer_ids = await self._visible_customer_ids(organization_id=organization_id, actor_id=actor_id)
        self._ensure_access(
            support_case=existing,
            role=role,
            actor_id=actor_id,
            visible_customer_ids=visible_customer_ids,
        )

        updated = await self.support_repo.update_by_id(
            item_id=case_id,
            organization_id=organization_id,
            payload=payload.model_dump(mode="json", exclude_unset=True),
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Support case not found")
        return updated

    async def delete_case(
        self,
        *,
        case_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
    ) -> None:
        existing = await self.support_repo.get_by_id(item_id=case_id, organization_id=organization_id)
        if existing is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Support case not found")
        visible_customer_ids = await self._visible_customer_ids(organization_id=organization_id, actor_id=actor_id)
        self._ensure_access(
            support_case=existing,
            role=role,
            actor_id=actor_id,
            visible_customer_ids=visible_customer_ids,
        )

        deleted = await self.support_repo.delete_by_id(item_id=case_id, organization_id=organization_id)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Support case not found")
