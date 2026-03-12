from __future__ import annotations

from datetime import date

from pydantic import Field

from app.core.constants import DealStage
from app.models.base_model import DocumentBase, utc_now


class DealDocument(DocumentBase):
    name: str = Field(min_length=1, max_length=180)
    company_id: str | None = None
    customer_id: str | None = None
    owner_id: str
    member_ids: list[str] = Field(default_factory=list)
    value: float = Field(default=0, ge=0)
    stage: DealStage = DealStage.DISCOVERY
    expected_close_date: date | None = None
    stage_entered_at: date | None = None
    lost_reason: str | None = None
    metadata: dict = Field(default_factory=dict)

    def model_post_init(self, __context: dict) -> None:
        if self.stage_entered_at is None:
            self.stage_entered_at = utc_now().date()
