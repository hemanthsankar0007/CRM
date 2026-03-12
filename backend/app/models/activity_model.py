from __future__ import annotations

from pydantic import Field

from app.core.constants import ActivityType
from app.models.base_model import DocumentBase


class ActivityDocument(DocumentBase):
    activity_type: ActivityType
    entity_type: str = Field(min_length=1, max_length=80)
    entity_id: str
    actor_id: str
    message: str
    metadata: dict = Field(default_factory=dict)

