from __future__ import annotations

from app.core.constants import ActivityType
from app.services.activity_service import ActivityService


async def handle_email_job_created(
    *,
    email_job: dict,
    actor_id: str,
    organization_id: str,
    activity_service: ActivityService,
) -> None:
    await activity_service.track(
        organization_id=organization_id,
        created_by=actor_id,
        actor_id=actor_id,
        entity_type="email_job",
        entity_id=email_job["id"],
        activity_type=ActivityType.EMAIL_QUEUED,
        message=f"Email job queued via {email_job['provider']}",
        metadata={"status": str(email_job["status"]), "type": str(email_job["type"])},
    )

