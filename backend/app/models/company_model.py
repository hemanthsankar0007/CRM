from __future__ import annotations

from pydantic import Field, HttpUrl

from app.models.base_model import DocumentBase


class CompanyDocument(DocumentBase):
    name: str = Field(min_length=1, max_length=180)
    industry: str | None = None
    website: HttpUrl | None = None
    owner_id: str
    work_phone: str | None = None
    address: str | None = None
    employee_size: str | None = None
    customer_ids: list[str] = Field(default_factory=list)
    deal_ids: list[str] = Field(default_factory=list)
