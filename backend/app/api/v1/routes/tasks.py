from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import UserRole
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.repositories.activity_repo import ActivityRepository
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.repositories.email_repo import EmailRepository
from app.repositories.notification_repo import NotificationRepository
from app.repositories.task_repo import TaskRepository
from app.repositories.user_repo import UserRepository
from app.schemas.task_schema import TaskCreate, TaskResponse, TaskUpdate
from app.services.activity_service import ActivityService
from app.services.email_service import EmailService
from app.services.notification_service import NotificationService
from app.services.queue_service import QueueService
from app.services.scheduler_service import SchedulerService
from app.services.task_service import TaskService


router = APIRouter(prefix="/tasks", tags=["tasks"])


def get_service(db: AsyncIOMotorDatabase) -> TaskService:
    email_service = EmailService(email_repo=EmailRepository(db), queue_service=QueueService())
    notification_service = NotificationService(
        email_service=email_service,
        user_repo=UserRepository(db),
        notification_repo=NotificationRepository(db),
    )
    activity_service = ActivityService(activity_repo=ActivityRepository(db))
    return TaskService(
        task_repo=TaskRepository(db),
        activity_service=activity_service,
        notification_service=notification_service,
        customer_repo=CustomerRepository(db),
        deal_repo=DealRepository(db),
    )


@router.post("/", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> TaskResponse:
    task = await get_service(db).create_task(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        payload=payload,
    )
    return TaskResponse(**task)


@router.get("/", response_model=list[TaskResponse])
async def list_tasks(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[TaskResponse]:
    tasks = await get_service(db).list_tasks(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return [TaskResponse(**task) for task in tasks]


@router.get("/{task_id}", response_model=TaskResponse)
async def get_task(
    task_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> TaskResponse:
    task = await get_service(db).get_task(
        task_id=task_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return TaskResponse(**task)


@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: str,
    payload: TaskUpdate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> TaskResponse:
    task = await get_service(db).update_task(
        task_id=task_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
        payload=payload,
    )
    return TaskResponse(**task)


@router.post("/escalate-overdue", response_model=list[TaskResponse])
async def escalate_overdue_tasks(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> list[TaskResponse]:
    tasks = await get_service(db).escalate_overdue_tasks(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
    )
    return [TaskResponse(**task) for task in tasks]


@router.post("/remind-due-soon")
async def remind_due_soon_tasks(
    days_ahead: int = Query(default=1, ge=0, le=14),
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> dict:
    scheduler = SchedulerService(
        task_repo=TaskRepository(db),
        email_service=EmailService(email_repo=EmailRepository(db), queue_service=QueueService()),
        user_repo=UserRepository(db),
    )
    return await scheduler.run_due_soon_task_scan(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        days_ahead=days_ahead,
    )


@router.delete(
    "/{task_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    response_model=None,
)
async def delete_task(
    task_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> Response:
    await get_service(db).delete_task(
        task_id=task_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
