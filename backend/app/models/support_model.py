from __future__ import annotations

from pydantic import Field

from app.core.constants import SupportStatus, TaskPriority
from app.models.base_model import DocumentBase


class SupportCaseDocument(DocumentBase):
    title: str = Field(min_length=1, max_length=180)
    description: str | None = None
    customer_id: str | None = None
    owner_id: str | None = None
    priority: TaskPriority = TaskPriority.MEDIUM
    status: SupportStatus = SupportStatus.OPEN

