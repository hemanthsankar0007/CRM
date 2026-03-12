from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import UserRole
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context
from app.repositories.activity_repo import ActivityRepository
from app.repositories.automation_repo import AutomationRuleRepository
from app.repositories.company_repo import CompanyRepository
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.repositories.support_repo import SupportRepository
from app.repositories.task_repo import TaskRepository
from app.schemas.activity_schema import ActivityResponse
from app.services.activity_service import ActivityService


router = APIRouter(prefix="/activities", tags=["activities"])


async def _build_visibility_sets(
    *,
    db: AsyncIOMotorDatabase,
    organization_id: str,
    actor_id: str,
) -> dict[str, set[str]]:
    customer_repo = CustomerRepository(db)
    deal_repo = DealRepository(db)
    task_repo = TaskRepository(db)
    company_repo = CompanyRepository(db)
    support_repo = SupportRepository(db)
    automation_repo = AutomationRuleRepository(db)

    customers = await customer_repo.list(
        organization_id=organization_id,
        filters={"$or": [{"owner_id": actor_id}, {"created_by": actor_id}]},
    )
    customer_ids = {str(customer.get("id")) for customer in customers if customer.get("id")}

    deals = await deal_repo.list(
        organization_id=organization_id,
        filters={"$or": [{"owner_id": actor_id}, {"created_by": actor_id}, {"member_ids": actor_id}]},
    )
    deal_ids = {str(deal.get("id")) for deal in deals if deal.get("id")}

    tasks = await task_repo.list(
        organization_id=organization_id,
        filters={
            "$or": [
                {"assigned_to": actor_id},
                {"created_by": actor_id},
                {"customer_id": {"$in": list(customer_ids)}},
                {"deal_id": {"$in": list(deal_ids)}},
            ]
        },
    )
    task_ids = {str(task.get("id")) for task in tasks if task.get("id")}
    task_customer_ids = {str(task.get("customer_id")) for task in tasks if task.get("customer_id")}
    customer_ids.update(task_customer_ids)

    support_cases = await support_repo.list(
        organization_id=organization_id,
        filters={
            "$or": [
                {"owner_id": actor_id},
                {"created_by": actor_id},
                {"customer_id": {"$in": list(customer_ids)}},
            ]
        },
    )
    support_ids = {str(case.get("id")) for case in support_cases if case.get("id")}
    customer_ids.update({str(case.get("customer_id")) for case in support_cases if case.get("customer_id")})

    companies = await company_repo.list(
        organization_id=organization_id,
        filters={
            "$or": [
                {"owner_id": actor_id},
                {"created_by": actor_id},
                {"customer_ids": {"$in": list(customer_ids)}},
                {"deal_ids": {"$in": list(deal_ids)}},
            ]
        },
    )
    company_ids = {str(company.get("id")) for company in companies if company.get("id")}

    rules = await automation_repo.list(
        organization_id=organization_id,
        filters={"$or": [{"created_by": actor_id}, {"sender_user_id": actor_id}]},
    )
    automation_ids = {str(rule.get("id")) for rule in rules if rule.get("id")}

    return {
        "customers": customer_ids,
        "deals": deal_ids,
        "tasks": task_ids,
        "companies": company_ids,
        "support": support_ids,
        "automations": automation_ids,
    }


def _is_activity_visible(
    *,
    activity: dict,
    actor_id: str,
    visibility: dict[str, set[str]],
) -> bool:
    if str(activity.get("actor_id") or "") == actor_id:
        return True

    entity_type = str(activity.get("entity_type") or "")
    entity_id = str(activity.get("entity_id") or "")
    metadata = activity.get("metadata") or {}

    entity_map = {
        "customer": "customers",
        "deal": "deals",
        "task": "tasks",
        "company": "companies",
        "support": "support",
        "automation": "automations",
    }
    group = entity_map.get(entity_type)
    if group and entity_id and entity_id in visibility.get(group, set()):
        return True

    if str(metadata.get("customer_id") or "") in visibility.get("customers", set()):
        return True
    if str(metadata.get("deal_id") or "") in visibility.get("deals", set()):
        return True
    if str(metadata.get("task_id") or "") in visibility.get("tasks", set()):
        return True
    return False


@router.get("/", response_model=list[ActivityResponse])
async def list_activities(
    entity_type: str | None = Query(default=None),
    entity_id: str | None = Query(default=None),
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[ActivityResponse]:
    service = ActivityService(ActivityRepository(db))
    filters: dict[str, str] = {}
    if entity_type:
        filters["entity_type"] = entity_type
    if entity_id:
        filters["entity_id"] = entity_id

    activities = await service.list_by_organization(
        organization_id=auth.organization_id,
        filters=filters or None,
    )
    if auth.role != UserRole.ADMIN:
        visibility = await _build_visibility_sets(
            db=db,
            organization_id=auth.organization_id,
            actor_id=auth.user_id,
        )
        activities = [
            activity
            for activity in activities
            if _is_activity_visible(activity=activity, actor_id=auth.user_id, visibility=visibility)
        ]
    return [ActivityResponse(**activity) for activity in activities]
