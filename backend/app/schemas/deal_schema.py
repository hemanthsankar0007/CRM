from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.constants import DealStage


class DealCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    company_id: str | None = None
    customer_id: str | None = None
    owner_id: str | None = None
    member_ids: list[str] = Field(default_factory=list)
    value: float = Field(default=0, ge=0)
    stage: DealStage = DealStage.DISCOVERY
    expected_close_date: date | None = None


class DealUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=180)
    company_id: str | None = None
    customer_id: str | None = None
    owner_id: str | None = None
    member_ids: list[str] | None = None
    value: float | None = Field(default=None, ge=0)
    expected_close_date: date | None = None
    metadata: dict | None = None


class DealStageUpdate(BaseModel):
    stage: DealStage
    lost_reason: str | None = None


class DealResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    created_by: str
    name: str
    company_id: str | None
    customer_id: str | None
    owner_id: str
    member_ids: list[str] = Field(default_factory=list)
    value: float
    stage: DealStage
    expected_close_date: date | None
    stage_entered_at: date | None = None
    lost_reason: str | None = None
    metadata: dict = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime
