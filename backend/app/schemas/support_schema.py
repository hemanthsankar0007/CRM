from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.constants import SupportStatus, TaskPriority


class SupportCaseCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    description: str | None = None
    customer_id: str | None = None
    owner_id: str | None = None
    priority: TaskPriority = TaskPriority.MEDIUM


class SupportCaseUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=180)
    description: str | None = None
    customer_id: str | None = None
    owner_id: str | None = None
    priority: TaskPriority | None = None
    status: SupportStatus | None = None


class SupportCaseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    created_by: str
    title: str
    description: str | None
    customer_id: str | None
    owner_id: str | None
    priority: TaskPriority
    status: SupportStatus = SupportStatus.OPEN
    created_at: datetime
    updated_at: datetime
