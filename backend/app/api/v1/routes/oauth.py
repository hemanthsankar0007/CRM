from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import RedirectResponse
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import get_settings
from app.core.constants import OAuthProvider
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.utils.helpers import to_object_id
from app.utils.token_encryption import encrypt_token

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/oauth", tags=["oauth"])

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"


# ---------------------------------------------------------------------------
# Status
# ---------------------------------------------------------------------------

@router.get("/status")
async def get_oauth_status(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> dict:
    repo = OAuthTokenRepository(db)
    google_token = await repo.get_by_user_and_provider(
        user_id=auth.user_id, provider=OAuthProvider.GOOGLE
    )
    return {
        "google": {
            "connected": google_token is not None,
            "email": google_token.get("connected_email") if google_token else None,
        }
    }


# ---------------------------------------------------------------------------
# Google connect
# ---------------------------------------------------------------------------

@router.get("/google/connect")
async def google_connect(
    auth: AuthContext = Depends(get_auth_context),
) -> dict:
    settings = get_settings()
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GOOGLE_CLIENT_ID is not configured on the server.",
        )

    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": "https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email",
        "access_type": "offline",
        "prompt": "consent",
        "state": auth.user_id,  # carry user_id through the redirect
    }
    redirect_url = f"{GOOGLE_AUTH_URL}?{urlencode(params)}"
    return {"redirect_url": redirect_url}


# ---------------------------------------------------------------------------
# Google callback
# ---------------------------------------------------------------------------

@router.get("/google/callback")
async def google_callback(
    code: str,
    state: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> RedirectResponse:
    settings = get_settings()
    frontend_url = str(settings.FRONTEND_URL).rstrip("/")

    # Exchange code for tokens
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            token_resp = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                    "grant_type": "authorization_code",
                },
            )
        token_resp.raise_for_status()
        token_data = token_resp.json()
    except Exception as exc:
        logger.exception("Google token exchange failed: %s", exc)
        return RedirectResponse(f"{frontend_url}/settings?oauth=google&status=error")

    access_token: str = token_data["access_token"]
    refresh_token: str = token_data.get("refresh_token", "")
    expires_in: int = token_data.get("expires_in", 3600)
    expiry = datetime.now(UTC) + timedelta(seconds=expires_in)

    # Fetch user email
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            info_resp = await client.get(
                GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
        info_resp.raise_for_status()
        connected_email: str = info_resp.json().get("email", "")
    except Exception as exc:
        logger.exception("Google userinfo fetch failed: %s", exc)
        connected_email = ""

    user_id = str(state or "").strip()  # passed through state param
    if not user_id:
        return RedirectResponse(f"{frontend_url}/settings?oauth=google&status=error&reason=missing_state")

    try:
        user_doc = await db["users"].find_one({"_id": to_object_id(user_id)})
    except HTTPException:
        return RedirectResponse(f"{frontend_url}/settings?oauth=google&status=error&reason=invalid_state")

    if user_doc is None:
        return RedirectResponse(f"{frontend_url}/settings?oauth=google&status=error&reason=user_not_found")

    organization_id = str(user_doc.get("organization_id") or "")
    if not organization_id:
        return RedirectResponse(f"{frontend_url}/settings?oauth=google&status=error&reason=missing_org")

    repo = OAuthTokenRepository(db)

    await repo.upsert_for_user(
        user_id=user_id,
        organization_id=organization_id,
        provider=OAuthProvider.GOOGLE,
        encrypted_access_token=encrypt_token(access_token),
        encrypted_refresh_token=encrypt_token(refresh_token) if refresh_token else "",
        token_expiry=expiry,
        connected_email=connected_email,
        scopes=["https://www.googleapis.com/auth/gmail.send"],
        created_by=user_id,
    )

    logger.info("Google OAuth connected for user %s (%s)", user_id, connected_email)
    return RedirectResponse(f"{frontend_url}/settings?oauth=google&status=connected")


# ---------------------------------------------------------------------------
# Disconnect
# ---------------------------------------------------------------------------

@router.delete("/{provider}/disconnect")
async def disconnect_oauth(
    provider: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> dict:
    try:
        oauth_provider = OAuthProvider(provider)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown provider: {provider}",
        )

    repo = OAuthTokenRepository(db)
    deleted = await repo.delete_for_user(user_id=auth.user_id, provider=oauth_provider)
    return {"disconnected": deleted, "provider": provider}
