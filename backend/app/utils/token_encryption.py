from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet

from app.core.config import get_settings


def _build_key(secret: str) -> bytes:
    digest = hashlib.sha256(secret.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def encrypt_token(value: str) -> str:
    settings = get_settings()
    fernet = Fernet(_build_key(settings.JWT_SECRET))
    return fernet.encrypt(value.encode("utf-8")).decode("utf-8")


def decrypt_token(value: str) -> str:
    settings = get_settings()
    fernet = Fernet(_build_key(settings.JWT_SECRET))
    return fernet.decrypt(value.encode("utf-8")).decode("utf-8")

