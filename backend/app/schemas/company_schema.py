from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class CompanyCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    industry: str | None = None
    website: HttpUrl | None = None
    owner_id: str
    work_phone: str | None = None
    address: str | None = None
    employee_size: str | None = None
    customer_ids: list[str] = Field(default_factory=list)


class CompanyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=180)
    industry: str | None = None
    website: HttpUrl | None = None
    owner_id: str | None = None
    work_phone: str | None = None
    address: str | None = None
    employee_size: str | None = None
    customer_ids: list[str] | None = None
    deal_ids: list[str] | None = None


class CompanyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    created_by: str
    name: str
    industry: str | None = None
    website: HttpUrl | None = None
    owner_id: str
    work_phone: str | None = None
    address: str | None = None
    employee_size: str | None = None
    customer_ids: list[str] = Field(default_factory=list)
    deal_ids: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
