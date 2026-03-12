from __future__ import annotations

from pydantic import EmailStr, Field
from datetime import datetime

from app.core.constants import UserRole
from app.models.base_model import DocumentBase


class UserDocument(DocumentBase):
    full_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    hashed_password: str
    role: UserRole = UserRole.SALES
    can_create_customers: bool = True
    is_active: bool = True
    timezone: str = "UTC"
    invited: bool = False
    invite_sent_at: datetime | None = None
    invite_accepted_at: datetime | None = None
