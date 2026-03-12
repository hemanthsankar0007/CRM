from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.core.constants import OAuthProvider
from app.models.base_model import DocumentBase


class OAuthTokenDocument(DocumentBase):
    """Stores per-user OAuth tokens encrypted at rest.

    ``encrypted_access_token`` and ``encrypted_refresh_token`` are Fernet-
    encrypted blobs produced by :mod:`app.utils.token_encryption`.
    ``token_expiry`` is the UTC datetime at which the access token expires.
    """

    user_id: str = Field(description="The CRM user who connected this provider")
    provider: OAuthProvider
    encrypted_access_token: str
    encrypted_refresh_token: str
    token_expiry: datetime
    connected_email: str = Field(description="The Gmail / Outlook address used")
    scopes: list[str] = Field(default_factory=list)
