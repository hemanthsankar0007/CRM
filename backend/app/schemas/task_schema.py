from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.constants import TaskPriority, TaskType


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    task_type: TaskType = TaskType.FOLLOW_UP
    priority: TaskPriority = TaskPriority.MEDIUM
    due_date: date
    assigned_to: str
    customer_id: str | None = None
    deal_id: str | None = None
    repeat: str = "none"


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=180)
    task_type: TaskType | None = None
    priority: TaskPriority | None = None
    status: str | None = None
    due_date: date | None = None
    assigned_to: str | None = None
    customer_id: str | None = None
    deal_id: str | None = None
    repeat: str | None = None
    escalated: bool | None = None


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    created_by: str
    title: str
    task_type: TaskType
    priority: TaskPriority
    status: str = "open"
    due_date: date
    assigned_to: str
    customer_id: str | None
    deal_id: str | None
    repeat: str
    escalated: bool = False
    created_at: datetime
    updated_at: datetime
