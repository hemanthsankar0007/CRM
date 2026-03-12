from __future__ import annotations

from datetime import date

from pydantic import Field

from app.core.constants import TaskPriority, TaskType
from app.models.base_model import DocumentBase


class TaskDocument(DocumentBase):
    title: str = Field(min_length=1, max_length=180)
    task_type: TaskType = TaskType.FOLLOW_UP
    priority: TaskPriority = TaskPriority.MEDIUM
    status: str = "open"
    due_date: date
    assigned_to: str
    customer_id: str | None = None
    deal_id: str | None = None
    repeat: str = "none"
    escalated: bool = False

