from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta
from typing import Any

import bcrypt
from jose import JWTError, jwt

from app.core.config import get_settings


def hash_password(raw_password: str) -> str:
    # Pre-hash to avoid bcrypt's 72-byte input limit.
    prehashed = hashlib.sha256(raw_password.encode("utf-8")).hexdigest().encode("utf-8")
    return bcrypt.hashpw(prehashed, bcrypt.gensalt()).decode("utf-8")


def verify_password(raw_password: str, hashed_password: str) -> bool:
    try:
        hashed_bytes = hashed_password.encode("utf-8")
    except Exception:
        return False

    # Preferred path for new hashes.
    prehashed = hashlib.sha256(raw_password.encode("utf-8")).hexdigest().encode("utf-8")
    try:
        if bcrypt.checkpw(prehashed, hashed_bytes):
            return True
    except Exception:
        return False

    # Backward compatibility for legacy plain-bcrypt hashes.
    try:
        return bcrypt.checkpw(raw_password.encode("utf-8"), hashed_bytes)
    except Exception:
        return False


def create_access_token(subject: str, organization_id: str, role: str, expires_delta: timedelta | None = None) -> str:
    settings = get_settings()
    expire = datetime.now(UTC) + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode: dict[str, Any] = {
        "sub": subject,
        "organization_id": organization_id,
        "role": role,
        "exp": expire,
        "iat": datetime.now(UTC),
    }
    return jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except JWTError as exc:
        raise ValueError("Invalid access token") from exc


def _password_signature(hashed_password: str) -> str:
    return hashlib.sha256(hashed_password.encode("utf-8")).hexdigest()[:24]


def create_password_reset_token(
    *,
    subject: str,
    organization_id: str,
    email: str,
    password_hash: str,
    expires_delta: timedelta | None = None,
) -> str:
    settings = get_settings()
    expire = datetime.now(UTC) + (expires_delta or timedelta(minutes=30))
    to_encode: dict[str, Any] = {
        "sub": subject,
        "organization_id": organization_id,
        "email": email.lower(),
        "type": "password_reset",
        "pwd_sig": _password_signature(password_hash),
        "exp": expire,
        "iat": datetime.now(UTC),
    }
    return jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_password_reset_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except JWTError as exc:
        raise ValueError("Invalid or expired password reset token") from exc

    if payload.get("type") != "password_reset":
        raise ValueError("Invalid password reset token")
    return payload


def validate_password_signature(*, token_payload: dict[str, Any], hashed_password: str) -> bool:
    expected = str(token_payload.get("pwd_sig") or "")
    if not expected:
        return False
    return expected == _password_signature(hashed_password)
