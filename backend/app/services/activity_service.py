from __future__ import annotations

import logging

from app.core.constants import ActivityType
from app.repositories.activity_repo import ActivityRepository
from app.repositories.notification_repo import NotificationRepository
from app.repositories.user_repo import UserRepository
from app.services.notification_service import NotificationService
from app.utils.helpers import apply_audit_fields, utc_now


logger = logging.getLogger(__name__)


class ActivityService:
    def __init__(
        self,
        activity_repo: ActivityRepository,
        notification_service: NotificationService | None = None,
    ) -> None:
        self.activity_repo = activity_repo
        if notification_service is not None:
            self.notification_service = notification_service
        else:
            db = self.activity_repo.collection.database
            self.notification_service = NotificationService(
                user_repo=UserRepository(db),
                notification_repo=NotificationRepository(db),
            )

    async def track(
        self,
        *,
        organization_id: str,
        created_by: str,
        actor_id: str,
        entity_type: str,
        entity_id: str,
        activity_type: ActivityType,
        message: str,
        metadata: dict | None = None,
    ) -> dict:
        payload = {
            "actor_id": actor_id,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "activity_type": activity_type,
            "message": message,
            "metadata": metadata or {},
        }
        audited_payload = apply_audit_fields(
            payload,
            organization_id=organization_id,
            created_by=created_by,
        )
        activity = await self.activity_repo.create(audited_payload)
        try:
            await self.notification_service.notify_activity_event(
                organization_id=organization_id,
                actor_id=actor_id,
                activity=activity,
            )
        except Exception as exc:  # noqa: BLE001
            logger.exception("Failed to create in-app notification from activity: %s", exc)
        return activity

    async def list_by_organization(
        self,
        *,
        organization_id: str,
        filters: dict | None = None,
    ) -> list[dict]:
        activities = await self.activity_repo.list(organization_id=organization_id, filters=filters)
        now = utc_now()
        normalized: list[dict] = []
        for activity in activities:
            created_at = activity.get("created_at") or now
            updated_at = activity.get("updated_at") or created_at
            normalized.append(
                {
                    **activity,
                    "metadata": activity.get("metadata") or {},
                    "created_at": created_at,
                    "updated_at": updated_at,
                }
            )
        return normalized
