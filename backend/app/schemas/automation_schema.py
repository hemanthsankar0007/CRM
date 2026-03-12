from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.constants import (
    AutomationEnrollmentStatus,
    AutomationJobStatus,
    AutomationStatus,
    AutomationTrigger,
    ConditionField,
    ConditionOperator,
    DelayUnit,
)


# ─── Step / Condition / Safety ────────────────────────────────────────────────

class AutomationStep(BaseModel):
    step_order: int = Field(ge=0)
    delay_value: int = Field(ge=0, default=0)
    delay_unit: DelayUnit = DelayUnit.DAYS
    subject: str = Field(min_length=1, max_length=500)
    body: str = Field(min_length=1)


class AutomationCondition(BaseModel):
    field: ConditionField
    operator: ConditionOperator
    value: str


class SafetyControls(BaseModel):
    stop_if_reply: bool = False
    stop_if_deal_closed: bool = True
    stop_if_bounce: bool = True
    max_emails: int | None = Field(default=None, ge=1)


# ─── Create / Update ──────────────────────────────────────────────────────────

class AutomationRuleCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    trigger: AutomationTrigger = AutomationTrigger.MANUAL
    sender_user_id: str
    steps: list[AutomationStep] = Field(min_length=1)
    conditions: list[AutomationCondition] = Field(default_factory=list)
    safety: SafetyControls = Field(default_factory=SafetyControls)


class AutomationRuleUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    trigger: AutomationTrigger | None = None
    sender_user_id: str | None = None
    steps: list[AutomationStep] | None = None
    conditions: list[AutomationCondition] | None = None
    safety: SafetyControls | None = None
    status: AutomationStatus | None = None


# ─── Enrollment ───────────────────────────────────────────────────────────────

class EnrollCustomersRequest(BaseModel):
    customer_ids: list[str] = Field(min_length=1)
    start_step: int = Field(default=0, ge=0)


class EnrollFromProfileRequest(BaseModel):
    rule_id: str
    customer_id: str
    start_step: int = Field(default=0, ge=0)


# ─── Stats ────────────────────────────────────────────────────────────────────

class AutomationStats(BaseModel):
    emails_sent: int = 0
    emails_failed: int = 0
    enrollments_active: int = 0
    enrollments_completed: int = 0
    enrollments_stopped: int = 0


# ─── Response ─────────────────────────────────────────────────────────────────

class AutomationRuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    created_by: str
    name: str
    trigger: AutomationTrigger
    status: AutomationStatus
    sender_user_id: str
    steps: list[dict]
    conditions: list[dict]
    safety: dict
    emails_sent: int
    stats: AutomationStats
    created_at: datetime
    updated_at: datetime


class AutomationEnrollmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    rule_id: str
    customer_id: str
    next_step: int
    status: str
    stopped_reason: str | None
    created_at: datetime
    updated_at: datetime


class AutomationJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    rule_id: str
    enrollment_id: str | None
    step_order: int
    customer_id: str
    scheduled_time: datetime
    status: AutomationJobStatus
    error_message: str | None
    sent_at: datetime | None

