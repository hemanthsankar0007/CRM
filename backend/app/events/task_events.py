from __future__ import annotations

from app.core.constants import ActivityType
from app.services.activity_service import ActivityService
from app.services.notification_service import NotificationService


def _interaction_kind(task_type: str | None) -> str:
    normalized = str(task_type or "").strip().lower()
    if normalized == "call":
        return "call"
    if normalized == "email":
        return "email"
    if normalized == "meeting":
        return "meeting"
    if normalized == "follow_up":
        return "follow_up"
    return "task"


async def handle_task_created(
    *,
    task: dict,
    actor_id: str,
    organization_id: str,
    activity_service: ActivityService,
) -> None:
    await activity_service.track(
        organization_id=organization_id,
        created_by=actor_id,
        actor_id=actor_id,
        entity_type="task",
        entity_id=task["id"],
        activity_type=ActivityType.TASK_CREATED,
        message=f"Task created: {task['title']}",
        metadata={
            "due_date": str(task["due_date"]),
            "task_type": str(task.get("task_type") or "follow_up"),
            "assigned_to": str(task.get("assigned_to") or ""),
            "interaction_kind": _interaction_kind(task.get("task_type")),
        },
    )


async def handle_task_escalated(
    *,
    task: dict,
    actor_id: str,
    organization_id: str,
    activity_service: ActivityService,
    notification_service: NotificationService,
) -> None:
    await activity_service.track(
        organization_id=organization_id,
        created_by=actor_id,
        actor_id=actor_id,
        entity_type="task",
        entity_id=task["id"],
        activity_type=ActivityType.TASK_OVERDUE,
        message=f"Task escalated: {task['title']}",
        metadata={
            "escalated": True,
            "task_type": str(task.get("task_type") or "follow_up"),
            "assigned_to": str(task.get("assigned_to") or ""),
            "interaction_kind": _interaction_kind(task.get("task_type")),
        },
    )

    await notification_service.notify_overdue_tasks(
        organization_id=organization_id,
        actor_id=actor_id,
        recipient_emails=[],
        overdue_count=1,
    )

