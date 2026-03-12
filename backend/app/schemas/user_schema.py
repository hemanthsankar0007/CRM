from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.constants import UserRole


class UserCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: UserRole = UserRole.SALES
    can_create_customers: bool | None = None


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    role: UserRole | None = None
    can_create_customers: bool | None = None
    is_active: bool | None = None
    timezone: str | None = None


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    full_name: str
    email: EmailStr
    role: UserRole
    can_create_customers: bool = False
    is_active: bool
    timezone: str
    invited: bool = False
    invite_sent_at: datetime | None = None
    invite_accepted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class LoginRequest(BaseModel):
    email: EmailStr
    password: str
    organization_id: str | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_seconds: int
    invite_pending: bool = False


class RegisterRequest(BaseModel):
    organization_name: str = Field(min_length=2, max_length=140)
    admin_name: str = Field(min_length=1, max_length=120)
    admin_email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class OrganizationSummary(BaseModel):
    id: str
    name: str
    plan: str = "Free"


class RegisterResponse(TokenResponse):
    user: UserResponse
    organization: OrganizationSummary


class ForgotPasswordRequest(BaseModel):
    email: EmailStr
    organization_id: str | None = None


class ForgotPasswordResponse(BaseModel):
    message: str = "If an account exists for this email, a reset link has been sent."


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=20)
    password: str = Field(min_length=8, max_length=128)


class ResetPasswordResponse(BaseModel):
    message: str = "Password has been reset successfully."
