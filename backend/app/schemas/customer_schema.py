from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class CustomerCreate(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    phone_number: str | None = None
    job_title: str | None = None
    source: str = "other"
    score: int = Field(default=3, ge=1, le=5)
    owner_id: str | None = None
    company_ids: list[str] = Field(default_factory=list)
    follow_up_due_date: date | None = None
    journey_stage: str = "New"
    lead_state: str = "Open"
    lifecycle_status: str = "active"


class CustomerUpdate(BaseModel):
    first_name: str | None = Field(default=None, min_length=1, max_length=80)
    last_name: str | None = Field(default=None, min_length=1, max_length=80)
    phone_number: str | None = None
    job_title: str | None = None
    source: str | None = None
    score: int | None = Field(default=None, ge=1, le=5)
    owner_id: str | None = None
    company_ids: list[str] | None = None
    deal_ids: list[str] | None = None
    follow_up_due_date: date | None = None
    journey_stage: str | None = None
    lead_state: str | None = None
    lifecycle_status: str | None = None


class CustomerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    created_by: str
    first_name: str
    last_name: str
    email: EmailStr
    phone_number: str | None
    job_title: str | None
    source: str
    score: int
    owner_id: str
    company_ids: list[str] = Field(default_factory=list)
    deal_ids: list[str] = Field(default_factory=list)
    follow_up_due_date: date | None = None
    journey_stage: str = "New"
    lead_state: str = "Open"
    lifecycle_status: str = "active"
    notes: list[dict] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class CustomerNoteCreate(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
