from __future__ import annotations

from fastapi import HTTPException, status

from app.core.constants import UserRole
from app.repositories.company_repo import CompanyRepository
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.schemas.company_schema import CompanyCreate, CompanyUpdate
from app.utils.helpers import apply_audit_fields


class CompanyService:
    def __init__(
        self,
        company_repo: CompanyRepository,
        customer_repo: CustomerRepository | None = None,
        deal_repo: DealRepository | None = None,
    ) -> None:
        self.company_repo = company_repo
        self.customer_repo = customer_repo
        self.deal_repo = deal_repo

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

    def _ensure_access(
        self,
        *,
        company: dict,
        role: UserRole,
        actor_id: str,
        visible_customer_ids: set[str],
        visible_deal_ids: set[str],
    ) -> None:
        if role == UserRole.ADMIN:
            return
        direct_access = company.get("owner_id") == actor_id or company.get("created_by") == actor_id
        customer_access = bool(set(company.get("customer_ids") or []) & visible_customer_ids)
        deal_access = bool(set(company.get("deal_ids") or []) & visible_deal_ids)
        if not (direct_access or customer_access or deal_access):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")

    async def create_company(self, *, organization_id: str, actor_id: str, payload: CompanyCreate) -> dict:
        doc = apply_audit_fields(
            payload.model_dump(mode="json"),
            organization_id=organization_id,
            created_by=actor_id,
        )
        return await self.company_repo.create(doc)

    async def list_companies(self, *, organization_id: str, actor_id: str, role: UserRole) -> list[dict]:
        companies = await self.company_repo.list(organization_id=organization_id)
        if role == UserRole.ADMIN:
            return companies

        visible_customer_ids = await self._visible_customer_ids(organization_id=organization_id, actor_id=actor_id)
        visible_deal_ids = await self._visible_deal_ids(organization_id=organization_id, actor_id=actor_id)

        filtered: list[dict] = []
        for company in companies:
            direct_access = company.get("owner_id") == actor_id or company.get("created_by") == actor_id
            customer_access = bool(set(company.get("customer_ids") or []) & visible_customer_ids)
            deal_access = bool(set(company.get("deal_ids") or []) & visible_deal_ids)
            if direct_access or customer_access or deal_access:
                filtered.append(company)
        return filtered

    async def update_company(
        self,
        *,
        company_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
        payload: CompanyUpdate,
    ) -> dict:
        existing = await self.company_repo.get_by_id(item_id=company_id, organization_id=organization_id)
        if existing is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
        visible_customer_ids = await self._visible_customer_ids(organization_id=organization_id, actor_id=actor_id)
        visible_deal_ids = await self._visible_deal_ids(organization_id=organization_id, actor_id=actor_id)
        self._ensure_access(
            company=existing,
            role=role,
            actor_id=actor_id,
            visible_customer_ids=visible_customer_ids,
            visible_deal_ids=visible_deal_ids,
        )

        updated = await self.company_repo.update_by_id(
            item_id=company_id,
            organization_id=organization_id,
            payload=payload.model_dump(mode="json", exclude_unset=True),
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
        return updated

    async def delete_company(
        self,
        *,
        company_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
    ) -> None:
        existing = await self.company_repo.get_by_id(item_id=company_id, organization_id=organization_id)
        if existing is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
        visible_customer_ids = await self._visible_customer_ids(organization_id=organization_id, actor_id=actor_id)
        visible_deal_ids = await self._visible_deal_ids(organization_id=organization_id, actor_id=actor_id)
        self._ensure_access(
            company=existing,
            role=role,
            actor_id=actor_id,
            visible_customer_ids=visible_customer_ids,
            visible_deal_ids=visible_deal_ids,
        )

        deleted = await self.company_repo.delete_by_id(item_id=company_id, organization_id=organization_id)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
