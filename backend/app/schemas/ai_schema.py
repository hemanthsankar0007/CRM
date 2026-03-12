from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class GenerateEmailRequest(BaseModel):
    customer_name: str = Field(min_length=1, max_length=120)
    deal_stage: str = Field(default="Discussion", min_length=1, max_length=80)
    product: str = Field(default="KlyroCRM solution", min_length=1, max_length=180)
    # Fallback used when no interaction history is available from DB.
    last_interaction: str = Field(default="No recent interaction logged.", min_length=1, max_length=320)
    tone: str = Field(default="professional", min_length=1, max_length=40)
    user_notes: str = Field(default="", max_length=500)
    # Optional: when provided the route fetches real interaction history from DB.
    customer_id: str | None = Field(default=None, max_length=64)
    entity_type: str = Field(default="customer", max_length=40)

    @field_validator("tone", mode="before")
    @classmethod
    def normalize_tone(cls, value: str) -> str:
        normalized = str(value or "professional").strip().lower().replace("_", " ")
        mapping = {
            "friendly": "friendly",
            "professional": "professional",
            "formal": "professional",
            "follow-up": "follow-up",
            "follow up": "follow-up",
            "followup": "follow-up",
            "reminder": "follow-up",
            "proposal reminder": "proposal reminder",
            "proposal-reminder": "proposal reminder",
            "proposal_reminder": "proposal reminder",
        }
        return mapping.get(normalized, "professional")


class GenerateEmailResponse(BaseModel):
    subject: str
    body: str
