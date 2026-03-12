from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.core.constants import ActivityType


class ActivityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    created_by: str
    actor_id: str
    entity_type: str
    entity_id: str
    activity_type: ActivityType
    message: str
    metadata: dict
    created_at: datetime
    updated_at: datetime
