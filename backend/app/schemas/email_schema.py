from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.constants import EmailJobStatus, EmailJobType


class SendEmailRequest(BaseModel):
    """Schema for creating a new outgoing email job.

    Supports two payload styles:
    - Customer/OAuth emails: ``to`` + ``subject`` + ``html_body`` + ``sender_user_id``
    - System/SES emails: same but ``sender_user_id`` is optional
    """

    to: list[EmailStr] | EmailStr | None = None
    subject: str | None = Field(default=None, max_length=200)
    html_body: str | None = None
    sender_user_id: str | None = None
    provider: str = "ses"
    type: EmailJobType = EmailJobType.SYSTEM
    scheduled_for: datetime | None = None
    # Allow arbitrary extra payload fields to be forwarded as-is into the job's `payload` dict
    extra: dict[str, Any] = Field(default_factory=dict)

    def build_payload(self) -> dict[str, Any]:
        to = self.to
        if isinstance(to, str):
            to = [to]
        return {
            **({"to": to} if to else {}),
            **({"subject": self.subject} if self.subject else {}),
            **({"html_body": self.html_body} if self.html_body else {}),
            **({"sender_user_id": self.sender_user_id} if self.sender_user_id else {}),
            **self.extra,
        }


class EmailJobUpdate(BaseModel):
    status: EmailJobStatus | None = None
    retry_count: int | None = Field(default=None, ge=0)
    error_message: str | None = None


class EmailJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: str
    organization_id: str
    created_by: str
    type: EmailJobType
    provider: str
    payload: dict
    status: EmailJobStatus
    retry_count: int = 0
    scheduled_for: datetime | None = None
    error_message: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
