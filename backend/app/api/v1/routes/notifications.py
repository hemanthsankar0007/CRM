from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context
from app.repositories.notification_repo import NotificationRepository
from app.schemas.notification_schema import (
    ClearNotificationsResponse,
    MarkAllReadResponse,
    NotificationListResponse,
    NotificationResponse,
)


router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("/", response_model=NotificationListResponse)
async def list_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=25, ge=1, le=100),
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> NotificationListResponse:
    repo = NotificationRepository(db)
    items = await repo.list_for_user(
        organization_id=auth.organization_id,
        user_id=auth.user_id,
        unread_only=unread_only,
        limit=limit,
    )
    unread_count = await repo.count_unread_for_user(
        organization_id=auth.organization_id,
        user_id=auth.user_id,
    )
    return NotificationListResponse(
        items=[NotificationResponse(**item) for item in items],
        unread_count=unread_count,
    )


@router.patch("/{notification_id}/read", response_model=NotificationResponse)
async def mark_notification_read(
    notification_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> NotificationResponse:
    repo = NotificationRepository(db)
    updated = await repo.mark_read(
        notification_id=notification_id,
        organization_id=auth.organization_id,
        user_id=auth.user_id,
    )
    if updated is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    return NotificationResponse(**updated)


@router.post("/read-all", response_model=MarkAllReadResponse)
async def mark_all_notifications_read(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> MarkAllReadResponse:
    repo = NotificationRepository(db)
    count = await repo.mark_all_read(
        organization_id=auth.organization_id,
        user_id=auth.user_id,
    )
    return MarkAllReadResponse(updated_count=count)


@router.delete("/{notification_id}", status_code=status.HTTP_204_NO_CONTENT, response_model=None)
async def delete_notification(
    notification_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> None:
    repo = NotificationRepository(db)
    deleted = await repo.delete_for_user(
        notification_id=notification_id,
        organization_id=auth.organization_id,
        user_id=auth.user_id,
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")


@router.delete("/", response_model=ClearNotificationsResponse)
async def clear_notifications(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> ClearNotificationsResponse:
    repo = NotificationRepository(db)
    deleted = await repo.clear_for_user(
        organization_id=auth.organization_id,
        user_id=auth.user_id,
    )
    return ClearNotificationsResponse(deleted_count=deleted)
