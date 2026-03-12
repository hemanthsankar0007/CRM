from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.core.constants import (
    AutomationJobStatus,
    AutomationStatus,
    AutomationTrigger,
    RepeatType,
    ScheduleType,
)
from app.models.base_model import DocumentBase


class AutomationRuleDocument(DocumentBase):
    """Stores an automation rule (email sequence configuration)."""

    name: str
    trigger: AutomationTrigger = AutomationTrigger.MANUAL
    status: AutomationStatus = AutomationStatus.DRAFT

    # Recipients — list of customer IDs (empty = triggered dynamically)
    recipient_ids: list[str] = Field(default_factory=list)

    # Email account — user_id of the connected Gmail account to send from
    sender_user_id: str

    # Schedule
    schedule_type: ScheduleType = ScheduleType.IMMEDIATELY
    delay_hours: int | None = None       # used when schedule_type = AFTER_HOURS
    delay_days: int | None = None        # used when schedule_type = AFTER_DAYS
    specific_date: datetime | None = None  # used when schedule_type = SPECIFIC_DATE

    # Repeat
    repeat: RepeatType = RepeatType.NONE

    # Email content
    subject: str
    body: str  # HTML / plain — supports {{customer_name}} etc.

    # Stats (denormalized for quick display)
    emails_sent: int = Field(default=0, ge=0)


class AutomationEnrollmentDocument(DocumentBase):
    """Tracks one customer enrolled in one automation rule."""

    rule_id: str
    customer_id: str
    enrolled_at: datetime = Field(default_factory=lambda: __import__('datetime').datetime.utcnow())
    completed: bool = False


class AutomationJobDocument(DocumentBase):
    """One scheduled email send for a specific customer + rule combination."""

    rule_id: str
    customer_id: str
    sender_user_id: str
    scheduled_time: datetime
    status: AutomationJobStatus = AutomationJobStatus.PENDING
    error_message: str | None = None
    sent_at: datetime | None = None
    # Resolved at job-creation time so the worker doesn't need to re-fetch the rule
    subject: str
    body: str
