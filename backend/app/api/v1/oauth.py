"""Compatibility module for OAuth routes.

`app.api.v1.router` mounts routes from `app.api.v1.routes.oauth`.
This module re-exports that router so older imports do not drift.
"""

from __future__ import annotations

from app.api.v1.routes.oauth import router

__all__ = ["router"]
