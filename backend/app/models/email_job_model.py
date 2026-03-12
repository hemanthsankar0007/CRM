from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.core.constants import EmailJobStatus, EmailJobType
from app.models.base_model import DocumentBase


class EmailJobDocument(DocumentBase):
    type: EmailJobType = EmailJobType.SYSTEM
    provider: str = "ses"
    payload: dict = Field(default_factory=dict)
    status: EmailJobStatus = EmailJobStatus.PENDING
    retry_count: int = Field(default=0, ge=0)
    scheduled_for: datetime | None = None
    error_message: str | None = None

