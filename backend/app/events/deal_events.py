from __future__ import annotations

from app.core.constants import ActivityType, DealStage
from app.services.activity_service import ActivityService
from app.services.notification_service import NotificationService


async def handle_deal_stage_changed(
    *,
    deal: dict,
    previous_stage: str,
    actor_id: str,
    organization_id: str,
    notification_service: NotificationService,
    activity_service: ActivityService,
    participant_user_ids: list[str] | None = None,
) -> None:
    current_stage = str(deal["stage"])

    await activity_service.track(
        organization_id=organization_id,
        created_by=actor_id,
        actor_id=actor_id,
        entity_type="deal",
        entity_id=deal["id"],
        activity_type=ActivityType.DEAL_STAGE_CHANGED,
        message=f"Deal moved from {previous_stage} to {current_stage}",
        metadata={"previous_stage": previous_stage, "current_stage": current_stage},
    )

    await notification_service.notify_deal_stage_changed(
        organization_id=organization_id,
        actor_id=actor_id,
        deal_id=deal["id"],
        deal_name=str(deal.get("name") or "Deal"),
        previous_stage=previous_stage,
        current_stage=current_stage,
        participant_user_ids=participant_user_ids or [],
    )

    if current_stage != DealStage.CLOSED_WON.value:
        return

    await notification_service.notify_deal_won(
        organization_id=organization_id,
        actor_id=actor_id,
        recipient_emails=[],
        deal_name=deal["name"],
        deal_value=float(deal["value"]),
    )
