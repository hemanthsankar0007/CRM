from __future__ import annotations

from datetime import date

from pydantic import EmailStr, Field

from app.models.base_model import DocumentBase


class CustomerDocument(DocumentBase):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    phone_number: str | None = None
    job_title: str | None = None
    source: str = "other"
    score: int = Field(default=3, ge=1, le=5)
    owner_id: str
    company_ids: list[str] = Field(default_factory=list)
    deal_ids: list[str] = Field(default_factory=list)
    follow_up_due_date: date | None = None
    journey_stage: str = "New"
    lead_state: str = "Open"
    lifecycle_status: str = "active"
    notes: list[dict] = Field(default_factory=list)
