from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import UserRole
from app.core.database import get_db
from app.core.security import decode_access_token
from app.repositories.user_repo import UserRepository


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/users/login")


@dataclass(slots=True)
class AuthContext:
    user_id: str
    organization_id: str
    role: UserRole
    email: str
    can_create_customers: bool
    invitation_pending: bool = False


async def get_auth_context(
    token: str = Depends(oauth2_scheme),
    request: Request = None,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> AuthContext:
    try:
        payload = decode_access_token(token)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc

    user_id = payload.get("sub")
    organization_id = payload.get("organization_id")
    role_raw = payload.get("role")
    if not user_id or not organization_id or not role_raw:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload")

    try:
        role = UserRole(role_raw)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token role") from exc
    user_repo = UserRepository(db)
    user = await user_repo.get_by_id(user_id=user_id, organization_id=organization_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    invitation_pending = bool(user.get("invited"))
    if invitation_pending and request is not None:
        path = request.url.path.rstrip("/")
        allowed_paths = {
            "/api/v1/users/me",
            "/api/v1/users/invitations/accept",
        }
        if path not in allowed_paths:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invitation acceptance required before accessing workspace data",
            )

    return AuthContext(
        user_id=user_id,
        organization_id=organization_id,
        role=role,
        email=user["email"],
        can_create_customers=bool(
            user.get("can_create_customers", role in {UserRole.ADMIN, UserRole.SALES})
        ),
        invitation_pending=invitation_pending,
    )


def require_roles(*allowed_roles: UserRole) -> Callable[[AuthContext], AuthContext]:
    async def _check_roles(auth: AuthContext = Depends(get_auth_context)) -> AuthContext:
        if auth.role not in allowed_roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
        return auth

    return _check_roles
