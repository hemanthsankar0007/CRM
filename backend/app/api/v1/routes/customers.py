from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.database import get_db
from app.core.constants import UserRole
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.repositories.activity_repo import ActivityRepository
from app.repositories.automation_repo import (
    AutomationEnrollmentRepository,
    AutomationJobRepository,
    AutomationRuleRepository,
)
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.repositories.email_repo import EmailRepository
from app.repositories.notification_repo import NotificationRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.repositories.support_repo import SupportRepository
from app.repositories.task_repo import TaskRepository
from app.repositories.user_repo import UserRepository
from app.schemas.customer_schema import (
    CustomerCreate,
    CustomerNoteCreate,
    CustomerResponse,
    CustomerUpdate,
)
from app.services.activity_service import ActivityService
from app.services.automation_service import AutomationService
from app.services.customer_service import CustomerService
from app.services.email_service import EmailService
from app.services.notification_service import NotificationService
from app.services.queue_service import QueueService


router = APIRouter(prefix="/customers", tags=["customers"])


def get_service(db: AsyncIOMotorDatabase) -> CustomerService:
    email_service = EmailService(
        email_repo=EmailRepository(db),
        queue_service=QueueService(),
    )
    notification_service = NotificationService(
        email_service=email_service,
        user_repo=UserRepository(db),
        notification_repo=NotificationRepository(db),
    )
    automation_service = AutomationService(
        rule_repo=AutomationRuleRepository(db),
        enrollment_repo=AutomationEnrollmentRepository(db),
        job_repo=AutomationJobRepository(db),
        customer_repo=CustomerRepository(db),
        oauth_token_repo=OAuthTokenRepository(db),
        activity_service=ActivityService(ActivityRepository(db)),
        deal_repo=DealRepository(db),
    )
    return CustomerService(
        customer_repo=CustomerRepository(db),
        activity_service=ActivityService(ActivityRepository(db)),
        notification_service=notification_service,
        automation_service=automation_service,
        deal_repo=DealRepository(db),
        task_repo=TaskRepository(db),
        support_repo=SupportRepository(db),
    )


@router.post("/", response_model=CustomerResponse, status_code=status.HTTP_201_CREATED)
async def create_customer(
    payload: CustomerCreate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> CustomerResponse:
    if auth.role != UserRole.ADMIN and not auth.can_create_customers:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admins or users with lead-create permission can add leads",
        )
    service = get_service(db)
    customer = await service.create_customer(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        payload=payload,
    )
    return CustomerResponse(**customer)


@router.get("/", response_model=list[CustomerResponse])
async def list_customers(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[CustomerResponse]:
    service = get_service(db)
    customers = await service.list_customers(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return [CustomerResponse(**customer) for customer in customers]


@router.get("/{customer_id}", response_model=CustomerResponse)
async def get_customer(
    customer_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> CustomerResponse:
    service = get_service(db)
    customer = await service.get_customer(
        customer_id=customer_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return CustomerResponse(**customer)


@router.patch("/{customer_id}", response_model=CustomerResponse)
async def update_customer(
    customer_id: str,
    payload: CustomerUpdate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> CustomerResponse:
    service = get_service(db)
    customer = await service.update_customer(
        customer_id=customer_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
        payload=payload,
    )
    return CustomerResponse(**customer)


@router.post("/{customer_id}/notes", response_model=CustomerResponse)
async def add_customer_note(
    customer_id: str,
    payload: CustomerNoteCreate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> CustomerResponse:
    service = get_service(db)
    customer = await service.add_note(
        customer_id=customer_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
        note_text=payload.text,
    )
    return CustomerResponse(**customer)


@router.delete(
    "/{customer_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    response_model=None,
)
async def delete_customer(
    customer_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN)),
) -> Response:
    service = get_service(db)
    await service.delete_customer(customer_id=customer_id, organization_id=auth.organization_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
