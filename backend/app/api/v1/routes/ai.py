from __future__ import annotations

import asyncio
import json
import re

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.constants import UserRole
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.repositories.activity_repo import ActivityRepository
from app.schemas.ai_schema import GenerateEmailRequest, GenerateEmailResponse
from app.services.ai_cache import AIResponseCache
from app.services.ai_email_service import AIEmailService, GeminiEmailProvider


router = APIRouter(prefix="/ai", tags=["ai"])

_cache: AIResponseCache | None = None


def _get_cache() -> AIResponseCache:
    global _cache
    if _cache is None:
        settings = get_settings()
        _cache = AIResponseCache(ttl_seconds=settings.AI_CACHE_TTL_SECONDS)
    return _cache


def _get_service() -> AIEmailService:
    settings = get_settings()
    return AIEmailService(
        provider=GeminiEmailProvider(
            api_key=settings.GEMINI_API_KEY,
            model=settings.GEMINI_MODEL,
            timeout_seconds=settings.GEMINI_TIMEOUT_SECONDS,
        ),
        cache=_get_cache(),
    )


class GenerateSequenceRequest(BaseModel):
    goal: str = Field(min_length=3, max_length=500)
    num_steps: int = Field(default=3, ge=1, le=5)


class GeneratedStep(BaseModel):
    step_order: int
    delay_value: int
    delay_unit: str
    subject: str
    body: str


class GenerateSequenceResponse(BaseModel):
    steps: list[GeneratedStep]


@router.post("/generate-email", response_model=GenerateEmailResponse)
async def generate_email(
    payload: GenerateEmailRequest,
    auth: AuthContext = Depends(get_auth_context),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> GenerateEmailResponse:
    service = _get_service()

    interaction_history: list[str] = []
    if payload.customer_id:
        activity_repo = ActivityRepository(db)
        activities = await activity_repo.list(
            organization_id=auth.organization_id,
            filters={
                "entity_id": payload.customer_id,
                "entity_type": payload.entity_type,
            },
        )
        interaction_history = [item["message"] for item in activities if item.get("message")]

    try:
        return await service.generate_follow_up_email(
            payload,
            interaction_history=interaction_history or None,
        )
    except RuntimeError as exc:
        message = str(exc)
        status_code = (
            status.HTTP_503_SERVICE_UNAVAILABLE
            if "not configured" in message.lower()
            else status.HTTP_502_BAD_GATEWAY
        )
        raise HTTPException(status_code=status_code, detail=message) from exc
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI provider timed out. Please try again.",
        ) from None
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI provider error: {exc}",
        ) from exc


@router.post("/generate-automation-sequence", response_model=GenerateSequenceResponse)
async def generate_automation_sequence(
    payload: GenerateSequenceRequest,
    auth: AuthContext = Depends(get_auth_context),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> GenerateSequenceResponse:
    settings = get_settings()
    if not settings.GEMINI_API_KEY:
        raise HTTPException(status_code=503, detail="AI not configured. Add GEMINI_API_KEY.")

    num_steps = max(1, min(payload.num_steps, 5))
    default_delays = [0, 3, 7, 14, 21][:num_steps]

    prompt = (
        "You are an expert SaaS sales email sequence writer.\n"
        f"Goal: {payload.goal}\n"
        f"Generate a {num_steps}-step outreach email sequence.\n"
        "Rules:\n"
        "- Each email must be under 80 words, natural and concise.\n"
        "- Use these exact template variables where appropriate: {{customer_name}}, {{sender_name}}\n"
        "- Step 0 sends immediately (delay_value=0).\n"
        f"- Suggested delays: {', '.join(f'Step {i}: {d} days' for i, d in enumerate(default_delays))}\n"
        "- delay_unit must be 'days', 'hours', or 'minutes'.\n"
        "- Body should be plain text (no HTML).\n\n"
        "Return ONLY a valid JSON array with this shape:\n"
        '[{"step_order":0,"delay_value":0,"delay_unit":"days","subject":"...","body":"..."}, ...]'
    )

    try:
        from google import genai  # noqa: PLC0415

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        response = await asyncio.wait_for(
            asyncio.to_thread(
                client.models.generate_content,
                model=settings.GEMINI_MODEL,
                contents=prompt,
            ),
            timeout=float(settings.GEMINI_TIMEOUT_SECONDS),
        )
        raw = (response.text or "").strip()
        json_match = re.search(r"\[[\s\S]*\]", raw)
        if not json_match:
            raise ValueError("No JSON array in AI response")

        steps_data = json.loads(json_match.group(0))
        steps: list[GeneratedStep] = []
        for i, step in enumerate(steps_data[:num_steps]):
            steps.append(
                GeneratedStep(
                    step_order=i,
                    delay_value=step.get("delay_value", default_delays[i]),
                    delay_unit=step.get("delay_unit", "days"),
                    subject=str(step.get("subject", f"Follow-up #{i + 1}")),
                    body=str(step.get("body", "")),
                )
            )
        return GenerateSequenceResponse(steps=steps)
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="AI timed out generating sequence") from None
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=502, detail=f"AI returned invalid JSON: {exc}") from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"AI sequence generation failed: {exc}") from exc
