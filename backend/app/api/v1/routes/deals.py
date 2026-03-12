from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import UserRole
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.repositories.activity_repo import ActivityRepository
from app.repositories.automation_repo import (
    AutomationEnrollmentRepository,
    AutomationJobRepository,
    AutomationRuleRepository,
)
from app.repositories.deal_repo import DealRepository
from app.repositories.email_repo import EmailRepository
from app.repositories.notification_repo import NotificationRepository
from app.repositories.customer_repo import CustomerRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.repositories.user_repo import UserRepository
from app.schemas.deal_schema import DealCreate, DealResponse, DealStageUpdate, DealUpdate
from app.services.activity_service import ActivityService
from app.services.automation_service import AutomationService
from app.services.deal_service import DealService
from app.services.email_service import EmailService
from app.services.notification_service import NotificationService
from app.services.queue_service import QueueService


router = APIRouter(prefix="/deals", tags=["deals"])


def get_service(db: AsyncIOMotorDatabase) -> DealService:
    email_service = EmailService(email_repo=EmailRepository(db), queue_service=QueueService())
    notification_service = NotificationService(
        email_service=email_service,
        user_repo=UserRepository(db),
        notification_repo=NotificationRepository(db),
    )
    activity_service = ActivityService(activity_repo=ActivityRepository(db))
    automation_service = AutomationService(
        rule_repo=AutomationRuleRepository(db),
        enrollment_repo=AutomationEnrollmentRepository(db),
        job_repo=AutomationJobRepository(db),
        customer_repo=CustomerRepository(db),
        oauth_token_repo=OAuthTokenRepository(db),
        activity_service=activity_service,
        deal_repo=DealRepository(db),
    )
    return DealService(
        deal_repo=DealRepository(db),
        notification_service=notification_service,
        activity_service=activity_service,
        automation_service=automation_service,
        customer_repo=CustomerRepository(db),
    )


@router.post("/", response_model=DealResponse, status_code=status.HTTP_201_CREATED)
async def create_deal(
    payload: DealCreate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> DealResponse:
    deal = await get_service(db).create_deal(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        payload=payload,
    )
    return DealResponse(**deal)


@router.get("/", response_model=list[DealResponse])
async def list_deals(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[DealResponse]:
    deals = await get_service(db).list_deals(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return [DealResponse(**deal) for deal in deals]


@router.get("/{deal_id}", response_model=DealResponse)
async def get_deal(
    deal_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> DealResponse:
    deal = await get_service(db).get_deal(
        deal_id=deal_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return DealResponse(**deal)


@router.patch("/{deal_id}", response_model=DealResponse)
async def update_deal(
    deal_id: str,
    payload: DealUpdate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> DealResponse:
    updated = await get_service(db).update_deal(
        deal_id=deal_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
        payload=payload,
    )
    return DealResponse(**updated)


@router.patch("/{deal_id}/stage", response_model=DealResponse)
async def update_deal_stage(
    deal_id: str,
    payload: DealStageUpdate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> DealResponse:
    updated = await get_service(db).update_stage(
        deal_id=deal_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
        payload=payload,
    )
    return DealResponse(**updated)


@router.delete(
    "/{deal_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    response_model=None,
)
async def delete_deal(
    deal_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN)),
) -> Response:
    await get_service(db).delete_deal(deal_id=deal_id, organization_id=auth.organization_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
