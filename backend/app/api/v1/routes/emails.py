from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import UserRole
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.events.email_events import handle_email_job_created
from app.repositories.activity_repo import ActivityRepository
from app.repositories.email_repo import EmailRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.schemas.email_schema import EmailJobResponse, SendEmailRequest
from app.services.activity_service import ActivityService
from app.services.email_service import EmailService
from app.services.queue_service import QueueService

router = APIRouter(prefix="/emails", tags=["emails"])


def get_service(db: AsyncIOMotorDatabase) -> EmailService:
    return EmailService(
        email_repo=EmailRepository(db),
        queue_service=QueueService(),
        oauth_token_repo=OAuthTokenRepository(db),
    )


@router.post("/jobs", response_model=EmailJobResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_email_job(
    payload: SendEmailRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES, UserRole.SUPPORT)),
) -> EmailJobResponse:
    service = get_service(db)
    job_payload = payload.build_payload()
    if payload.type.value == "system":
        job = await service.send_system_email(
            organization_id=auth.organization_id,
            created_by=auth.user_id,
            payload=job_payload,
            provider=payload.provider,
            scheduled_for=payload.scheduled_for,
        )
    else:
        job = await service.send_user_email(
            organization_id=auth.organization_id,
            created_by=auth.user_id,
            payload=job_payload,
            provider=payload.provider,
            scheduled_for=payload.scheduled_for,
        )

    await handle_email_job_created(
        email_job=job,
        actor_id=auth.user_id,
        organization_id=auth.organization_id,
        activity_service=ActivityService(ActivityRepository(db)),
    )
    return EmailJobResponse(**job)


@router.get("/jobs", response_model=list[EmailJobResponse])
async def list_email_jobs(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[EmailJobResponse]:
    jobs = await EmailRepository(db).list(organization_id=auth.organization_id)
    return [EmailJobResponse(**job) for job in jobs]


@router.delete(
    "/jobs/{job_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    response_model=None,
)
async def delete_email_job(
    job_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES, UserRole.SUPPORT)),
) -> Response:
    deleted = await EmailRepository(db).delete_by_id(
        item_id=job_id,
        organization_id=auth.organization_id,
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email job not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
