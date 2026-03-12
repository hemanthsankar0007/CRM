from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

from bson import ObjectId
from fastapi import HTTPException, status


def utc_now() -> datetime:
    return datetime.now(UTC)


def to_object_id(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid object id: {value}")
    return ObjectId(value)


def serialize_mongo_document(document: dict[str, Any] | None) -> dict[str, Any] | None:
    if document is None:
        return None
    parsed = dict(document)
    if "_id" in parsed:
        parsed["id"] = str(parsed.pop("_id"))
    return parsed


def apply_audit_fields(
    payload: dict[str, Any],
    *,
    organization_id: str,
    created_by: str,
    now: datetime | None = None,
) -> dict[str, Any]:
    current_time = now or utc_now()
    return {
        **payload,
        "organization_id": organization_id,
        "created_by": created_by,
        "created_at": current_time,
        "updated_at": current_time,
    }


def sanitize_for_mongo(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: sanitize_for_mongo(item) for key, item in value.items()}
    if isinstance(value, list):
        return [sanitize_for_mongo(item) for item in value]
    if isinstance(value, date) and not isinstance(value, datetime):
        return value.isoformat()
    return value


def paginated_response(*, items: list[dict[str, Any]], total: int, page: int, page_size: int) -> dict[str, Any]:
    return {
        "items": items,
        "meta": {
            "total": total,
            "page": page,
            "page_size": page_size,
            "pages": (total + page_size - 1) // page_size,
        },
    }

