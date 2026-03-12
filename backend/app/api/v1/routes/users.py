from __future__ import annotations

import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.constants import UserRole
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.repositories.email_repo import EmailRepository
from app.repositories.notification_repo import NotificationRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.repositories.user_repo import UserRepository
from app.schemas.user_schema import (
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    ResetPasswordResponse,
    TokenResponse,
    UserCreate,
    UserResponse,
    UserUpdate,
)
from app.services.email_service import EmailService
from app.services.notification_service import NotificationService
from app.services.queue_service import QueueService
from app.services.user_service import UserService

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/users", tags=["users"])


def get_service(db: AsyncIOMotorDatabase) -> UserService:
    user_repo = UserRepository(db)
    oauth_token_repo = OAuthTokenRepository(db)
    email_service = EmailService(
        email_repo=EmailRepository(db),
        queue_service=QueueService(),
        oauth_token_repo=oauth_token_repo,
    )
    notification_service = NotificationService(
        email_service=email_service,
        user_repo=user_repo,
        notification_repo=NotificationRepository(db),
    )
    return UserService(
        user_repo=user_repo,
        email_service=email_service,
        oauth_token_repo=oauth_token_repo,
        notification_service=notification_service,
    )


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncIOMotorDatabase = Depends(get_db)) -> RegisterResponse:
    service = get_service(db)
    created = await service.register_admin(payload=payload)
    return RegisterResponse(**created)


@router.post("/login", response_model=TokenResponse, status_code=status.HTTP_200_OK)
async def login(payload: LoginRequest, db: AsyncIOMotorDatabase = Depends(get_db)) -> TokenResponse:
    service = get_service(db)
    token = await service.login(payload=payload)
    return TokenResponse(**token)


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
async def forgot_password(
    payload: ForgotPasswordRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> ForgotPasswordResponse:
    service = get_service(db)
    await service.request_password_reset(
        email=payload.email,
        organization_id=payload.organization_id,
    )
    return ForgotPasswordResponse()


@router.post("/reset-password", response_model=ResetPasswordResponse)
async def reset_password(
    payload: ResetPasswordRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> ResetPasswordResponse:
    service = get_service(db)
    await service.reset_password(token=payload.token, password=payload.password)
    return ResetPasswordResponse()


@router.post(
    "/",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
)
async def create_user(
    payload: UserCreate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserResponse:
    service = get_service(db)
    created = await service.create_user(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        actor_email=auth.email,
        payload=payload,
    )
    return UserResponse(**created)


@router.get("/me", response_model=UserResponse)
async def me(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserResponse:
    repo = UserRepository(db)
    user = await repo.get_by_id(user_id=auth.user_id, organization_id=auth.organization_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return UserResponse(**user)


@router.get("/", response_model=list[UserResponse])
async def list_users(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[UserResponse]:
    service = get_service(db)
    users = await service.list_users(organization_id=auth.organization_id)
    return [UserResponse(**user) for user in users]


@router.post("/invitations/accept", response_model=UserResponse)
async def accept_invitation(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserResponse:
    service = get_service(db)
    updated = await service.accept_invitation(
        user_id=auth.user_id,
        organization_id=auth.organization_id,
    )
    return UserResponse(**updated)


@router.patch(
    "/{user_id}",
    response_model=UserResponse,
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
)
async def update_user(
    user_id: str,
    payload: UserUpdate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserResponse:
    service = get_service(db)
    updated = await service.update_user(
        user_id=user_id,
        organization_id=auth.organization_id,
        payload=payload,
    )
    return UserResponse(**updated)


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    response_model=None,
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
)
async def delete_user(
    user_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Response:
    service = get_service(db)
    await service.delete_user(
        user_id=user_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Google Sign-In (via Google access token from frontend OAuth popup)
# ---------------------------------------------------------------------------

class GoogleSignInRequest(BaseModel):
    access_token: str | None = None
    id_token: str | None = None


GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"
GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"


@router.post("/google-signin", response_model=TokenResponse)
async def google_signin(
    payload: GoogleSignInRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> TokenResponse:
    settings = get_settings()
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on this server.",
        )

    if not payload.id_token and not payload.access_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either id_token or access_token is required.",
        )

    # Prefer ID token verification when provided. This path avoids OAuth redirect issues.
    if payload.id_token:
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                resp = await client.get(
                    GOOGLE_TOKENINFO_URL,
                    params={"id_token": payload.id_token},
                )
            resp.raise_for_status()
            info = resp.json()
        except Exception as exc:
            logger.warning("Google tokeninfo lookup failed: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not verify Google token.",
            ) from exc

        if info.get("aud") != settings.GOOGLE_CLIENT_ID:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google token audience mismatch.",
            )
    else:
        # Fallback: access-token based OAuth userinfo lookup.
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                resp = await client.get(
                    GOOGLE_USERINFO_URL,
                    headers={"Authorization": f"Bearer {payload.access_token}"},
                )
            resp.raise_for_status()
            info = resp.json()
        except Exception as exc:
            logger.warning("Google userinfo lookup failed: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not verify Google token.",
            ) from exc

    email: str | None = info.get("email")
    if not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email not returned by Google.",
        )

    # Look up user(s) by email across all organisations
    repo = UserRepository(db)
    users = await repo.list_by_email(email=email)
    if not users:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No Klyro account found for this Google email. Please register first.",
        )

    # Pick first active user (most recent if multiple orgs share the email)
    user = next((u for u in users if u.get("is_active")), users[0])

    service = get_service(db)
    token_data = await service.build_token_response(user)
    return TokenResponse(**token_data)
