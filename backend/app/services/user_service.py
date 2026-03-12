from __future__ import annotations

import logging
from datetime import UTC
from datetime import timedelta
from urllib.parse import quote

from fastapi import HTTPException, status
from bson import ObjectId

from app.core.config import get_settings
from app.core.constants import EmailJobStatus, Environment, OAuthProvider, UserRole
from app.core.security import (
    create_access_token,
    create_password_reset_token,
    decode_password_reset_token,
    hash_password,
    validate_password_signature,
    verify_password,
)
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.repositories.user_repo import UserRepository
from app.schemas.user_schema import LoginRequest, RegisterRequest, UserCreate, UserUpdate
from app.services.email_service import EmailService
from app.services.notification_service import NotificationService
from app.utils.email_templates import password_reset_template, team_invitation_template
from app.utils.helpers import apply_audit_fields, utc_now


logger = logging.getLogger(__name__)


class UserService:
    def __init__(
        self,
        user_repo: UserRepository,
        email_service: EmailService | None = None,
        oauth_token_repo: OAuthTokenRepository | None = None,
        notification_service: NotificationService | None = None,
    ) -> None:
        self.user_repo = user_repo
        self.email_service = email_service
        self.oauth_token_repo = oauth_token_repo
        self.notification_service = notification_service

    async def create_user(
        self,
        *,
        organization_id: str,
        actor_id: str,
        actor_email: str,
        payload: UserCreate,
    ) -> dict:
        existing = await self.user_repo.get_by_email(email=payload.email, organization_id=organization_id)
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User already exists")

        inviter = await self.user_repo.get_by_id(user_id=actor_id, organization_id=organization_id)
        organization_name = (inviter or {}).get("organization_name")
        inviter_plan = (inviter or {}).get("plan", "Free")

        doc = apply_audit_fields(
            {
                "full_name": payload.full_name,
                "email": payload.email.lower(),
                "hashed_password": hash_password(payload.password),
                "role": payload.role.value,
                "can_create_customers": (
                    payload.can_create_customers
                    if payload.can_create_customers is not None
                    else payload.role in {UserRole.ADMIN, UserRole.SALES}
                ),
                "is_active": True,
                "timezone": "UTC",
                "invited": True,
                "invited_by": actor_id,
                "invite_sent_at": utc_now(),
                "organization_name": organization_name,
                "plan": inviter_plan,
            },
            organization_id=organization_id,
            created_by=actor_id,
        )
        created = await self.user_repo.create(doc)

        inviter_name = (inviter or {}).get("full_name") or actor_email

        await self._queue_team_invitation_email(
            organization_id=organization_id,
            inviter_user_id=actor_id,
            inviter_name=inviter_name,
            inviter_email=actor_email,
            invitee_name=created.get("full_name"),
            invitee_email=created["email"],
            invitee_role=created["role"],
            organization_name=organization_name,
            temporary_password=payload.password,
        )

        await self._create_team_invite_notification(
            organization_id=organization_id,
            invitee_user_id=created["id"],
            actor_id=actor_id,
            inviter_name=inviter_name,
            role=created["role"],
        )
        return created

    async def _create_team_invite_notification(
        self,
        *,
        organization_id: str,
        invitee_user_id: str,
        actor_id: str,
        inviter_name: str,
        role: str,
    ) -> None:
        if self.notification_service is None:
            return
        try:
            await self.notification_service.create_in_app_notification(
                organization_id=organization_id,
                user_id=invitee_user_id,
                created_by=actor_id,
                title="You were invited to KlyroCRM",
                message=f"{inviter_name} invited you as {str(role).replace('_', ' ').title()}.",
                kind="info",
                actor_id=actor_id,
                entity_type="user",
                entity_id=invitee_user_id,
                metadata={"type": "team_invite"},
            )
        except Exception:  # noqa: BLE001
            logger.exception("Failed to create in-app team invite notification for user %s", invitee_user_id)

    async def _queue_team_invitation_email(
        self,
        *,
        organization_id: str,
        inviter_user_id: str,
        inviter_name: str,
        inviter_email: str,
        invitee_name: str | None,
        invitee_email: str,
        invitee_role: str,
        organization_name: str | None,
        temporary_password: str | None = None,
    ) -> None:
        if self.email_service is None:
            return

        settings = get_settings()
        join_url = f"{str(settings.FRONTEND_URL).rstrip('/')}/login"
        invite_payload = team_invitation_template(
            invitee_email=invitee_email,
            invitee_name=invitee_name,
            inviter_name=inviter_name,
            inviter_email=inviter_email,
            role=invitee_role,
            join_url=join_url,
            organization_name=organization_name,
            temporary_password=temporary_password,
        )

        should_use_gmail = False
        if self.oauth_token_repo is not None:
            token_doc = await self.oauth_token_repo.get_by_user_and_provider(
                user_id=inviter_user_id,
                provider=OAuthProvider.GOOGLE,
            )
            should_use_gmail = token_doc is not None

        if should_use_gmail:
            try:
                user_payload = {**invite_payload, "sender_user_id": inviter_user_id}
                job = await self.email_service.send_user_email(
                    organization_id=organization_id,
                    created_by=inviter_user_id,
                    payload=user_payload,
                    provider="gmail",
                )
                await self._dispatch_immediately_if_local(job)
                return
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "Team invite Gmail send failed for inviter %s, falling back to SES: %s",
                    inviter_user_id,
                    exc,
                )

        # Fallback path when inviter has no connected Gmail (or Gmail send fails).
        settings = get_settings()
        system_payload = {
            **invite_payload,
            "from_address": str(settings.SES_FROM_ADDRESS or "").strip() or "notifications@klyrocrm.app",
            "reply_to": [inviter_email],
        }
        try:
            job = await self.email_service.send_system_email(
                organization_id=organization_id,
                created_by=inviter_user_id,
                payload=system_payload,
                provider="ses",
            )
            await self._dispatch_immediately_if_local(job)
        except Exception:  # noqa: BLE001
            logger.exception("Failed to queue team invitation email for %s", invitee_email)

    async def _dispatch_immediately_if_local(self, job: dict) -> None:
        if self.email_service is None:
            return
        if str(job.get("status") or "").lower() == EmailJobStatus.SENT.value:
            return
        settings = get_settings()
        should_dispatch_now = settings.APP_ENV == Environment.LOCAL or not str(settings.SQS_QUEUE_URL).strip()
        if not should_dispatch_now:
            return
        try:
            await self.email_service.dispatch_email_job(job=job)
            logger.info("Local dev: dispatched invite email job %s immediately", job.get("id"))
        except Exception as exc:  # noqa: BLE001
            logger.exception("Local dev: invite email dispatch failed for job %s", job.get("id"))
            try:
                await self.email_service.email_repo.update_by_id(
                    item_id=str(job.get("id") or ""),
                    organization_id=str(job.get("organization_id") or ""),
                    payload={
                        "status": EmailJobStatus.FAILED,
                        "error_message": str(exc),
                    },
                )
            except Exception:
                logger.exception("Could not mark failed email job %s", job.get("id"))

    async def register_admin(self, *, payload: RegisterRequest) -> dict:
        existing = await self.user_repo.list_by_email(email=payload.admin_email.lower())
        if existing:
            invited_candidates = [user for user in existing if bool(user.get("invited"))]
            if len(invited_candidates) == 1:
                return await self._claim_invited_user(invited_user=invited_candidates[0], payload=payload)
            if len(invited_candidates) > 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Multiple invitations found for this email. Contact your administrator.",
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists",
            )

        organization_id = str(ObjectId())
        doc = apply_audit_fields(
            {
                "full_name": payload.admin_name,
                "email": payload.admin_email.lower(),
                "hashed_password": hash_password(payload.password),
                "role": "admin",
                "can_create_customers": True,
                "is_active": True,
                "timezone": "UTC",
                "organization_name": payload.organization_name.strip(),
                "plan": "Free",
            },
            organization_id=organization_id,
            created_by="system",
        )
        created = await self.user_repo.create(doc)
        token = create_access_token(
            subject=created["id"],
            organization_id=created["organization_id"],
            role=created["role"],
            expires_delta=timedelta(minutes=60 * 24),
        )
        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_in_seconds": 60 * 60 * 24,
            "user": created,
            "organization": {
                "id": created["organization_id"],
                "name": payload.organization_name.strip(),
                "plan": "Free",
            },
        }

    async def _claim_invited_user(self, *, invited_user: dict, payload: RegisterRequest) -> dict:
        organization_name = invited_user.get("organization_name") or payload.organization_name.strip()
        plan = invited_user.get("plan") or "Free"

        updated = await self.user_repo.update_by_id(
            item_id=invited_user["id"],
            organization_id=invited_user["organization_id"],
            payload={
                "full_name": payload.admin_name.strip(),
                "hashed_password": hash_password(payload.password),
                "is_active": True,
                "can_create_customers": bool(
                    invited_user.get("can_create_customers", invited_user.get("role") in {"admin", "sales"})
                ),
                "invited": False,
                "invite_accepted_at": utc_now(),
                "organization_name": organization_name,
                "plan": plan,
            },
        )
        assert updated is not None

        token = create_access_token(
            subject=updated["id"],
            organization_id=updated["organization_id"],
            role=updated["role"],
            expires_delta=timedelta(minutes=60 * 24),
        )

        await self._ensure_welcome_notification(user=updated)

        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_in_seconds": 60 * 60 * 24,
            "user": updated,
            "organization": {
                "id": updated["organization_id"],
                "name": organization_name,
                "plan": plan,
            },
        }

    async def login(self, *, payload: LoginRequest) -> dict:
        user: dict | None = None
        if payload.organization_id:
            user = await self.user_repo.get_by_email(
                email=payload.email.lower(),
                organization_id=payload.organization_id,
            )
        else:
            users = await self.user_repo.list_by_email(email=payload.email.lower())
            if len(users) > 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Multiple workspaces found for this email. Provide organization_id.",
                )
            user = users[0] if users else None
        if user is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
        if not verify_password(payload.password, user["hashed_password"]):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
        if not user["is_active"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is inactive")

        if not user.get("invited"):
            await self._ensure_welcome_notification(user=user)

        token = create_access_token(
            subject=user["id"],
            organization_id=user["organization_id"],
            role=user["role"],
            expires_delta=timedelta(minutes=60 * 24),
        )
        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_in_seconds": 60 * 60 * 24,
            "invite_pending": bool(user.get("invited")),
        }

    async def build_token_response(self, user: dict) -> dict:
        """Create a TokenResponse dict for an already-verified user (e.g. Google Sign-In)."""
        if not user.get("is_active", True):
            from fastapi import HTTPException, status as http_status
            raise HTTPException(
                status_code=http_status.HTTP_403_FORBIDDEN,
                detail="User account is inactive.",
            )
        token = create_access_token(
            subject=user["id"],
            organization_id=user["organization_id"],
            role=user["role"],
            expires_delta=timedelta(minutes=60 * 24),
        )
        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_in_seconds": 60 * 60 * 24,
            "invite_pending": bool(user.get("invited")),
        }

    async def list_users(self, *, organization_id: str) -> list[dict]:
        return await self.user_repo.list(organization_id=organization_id)

    async def accept_invitation(self, *, user_id: str, organization_id: str) -> dict:
        user = await self.user_repo.get_by_id(user_id=user_id, organization_id=organization_id)
        if user is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if not user.get("invited"):
            return user

        updated = await self.user_repo.update_by_id(
            item_id=user_id,
            organization_id=organization_id,
            payload={
                "invited": False,
                "invite_accepted_at": utc_now(),
                "is_active": True,
            },
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

        inviter_id = str(user.get("invited_by") or "")
        if inviter_id and self.notification_service is not None:
            try:
                await self.notification_service.create_in_app_notification(
                    organization_id=organization_id,
                    user_id=inviter_id,
                    created_by=user_id,
                    title="Team invitation accepted",
                    message=f"{updated.get('full_name') or updated.get('email')} accepted your invitation.",
                    kind="success",
                    actor_id=user_id,
                    entity_type="user",
                    entity_id=user_id,
                    metadata={"type": "team_invite_accepted"},
                )
            except Exception:  # noqa: BLE001
                logger.exception("Failed to notify inviter %s about invite acceptance", inviter_id)
        await self._ensure_welcome_notification(user=updated)
        return updated

    async def _ensure_welcome_notification(self, *, user: dict) -> None:
        if self.notification_service is None:
            return
        if user.get("welcome_notification_sent_at"):
            return
        try:
            await self.notification_service.notify_welcome(
                organization_id=user["organization_id"],
                user_id=user["id"],
                created_by=user["id"],
                user_name=user.get("full_name") or "there",
            )
            await self.user_repo.update_by_id(
                item_id=user["id"],
                organization_id=user["organization_id"],
                payload={"welcome_notification_sent_at": utc_now()},
            )
        except Exception:  # noqa: BLE001
            logger.exception("Failed to create welcome notification for user %s", user.get("id"))

    async def delete_user(
        self,
        *,
        user_id: str,
        organization_id: str,
        actor_id: str,
    ) -> None:
        if user_id == actor_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot remove your own account")

        target = await self.user_repo.get_by_id(user_id=user_id, organization_id=organization_id)
        if target is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

        if str(target.get("role")) == "admin":
            admins = await self.user_repo.list_admins(organization_id=organization_id)
            if len(admins) <= 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot remove the last admin from the workspace",
                )

        deleted = await self.user_repo.delete_by_id(item_id=user_id, organization_id=organization_id)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    async def update_user(
        self,
        *,
        user_id: str,
        organization_id: str,
        payload: UserUpdate,
    ) -> dict:
        updated = await self.user_repo.update_by_id(
            item_id=user_id,
            organization_id=organization_id,
            payload=payload.model_dump(mode="json", exclude_unset=True),
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        return updated

    async def request_password_reset(self, *, email: str, organization_id: str | None = None) -> None:
        normalized_email = email.strip().lower()
        candidates = (
            [await self.user_repo.get_by_email(email=normalized_email, organization_id=organization_id)]
            if organization_id
            else await self.user_repo.list_by_email(email=normalized_email)
        )
        users = [u for u in candidates if u and u.get("is_active", True)]
        if not users or self.email_service is None:
            return

        settings = get_settings()
        expires_minutes = max(5, int(settings.PASSWORD_RESET_EXPIRE_MINUTES))

        for user in users:
            token = create_password_reset_token(
                subject=user["id"],
                organization_id=user["organization_id"],
                email=user["email"],
                password_hash=user["hashed_password"],
                expires_delta=timedelta(minutes=expires_minutes),
            )
            reset_url = f"{str(settings.FRONTEND_URL).rstrip('/')}/reset-password?token={quote(token)}"
            payload = password_reset_template(
                recipient_email=user["email"],
                reset_url=reset_url,
                expires_minutes=expires_minutes,
            )
            try:
                job = await self.email_service.send_system_email(
                    organization_id=user["organization_id"],
                    created_by=user["id"],
                    payload=payload,
                    provider="ses",
                )
                await self._dispatch_immediately_if_local(job)
            except Exception:  # noqa: BLE001
                logger.exception("Failed to queue password reset email for user %s", user.get("id"))

    async def reset_password(self, *, token: str, password: str) -> None:
        try:
            payload = decode_password_reset_token(token)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

        user_id = str(payload.get("sub") or "")
        organization_id = str(payload.get("organization_id") or "")
        email = str(payload.get("email") or "").lower()
        if not user_id or not organization_id or not email:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid password reset token")

        user = await self.user_repo.get_by_id(user_id=user_id, organization_id=organization_id)
        if user is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid password reset token")
        if str(user.get("email") or "").lower() != email:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid password reset token")
        if not validate_password_signature(token_payload=payload, hashed_password=user["hashed_password"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This reset link has expired or has already been used.",
            )

        updated = await self.user_repo.update_by_id(
            item_id=user_id,
            organization_id=organization_id,
            payload={
                "hashed_password": hash_password(password),
                "password_reset_at": utc_now().astimezone(UTC),
            },
        )
        if updated is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Could not reset password")
