from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import UserRole
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.repositories.activity_repo import ActivityRepository
from app.repositories.automation_repo import (
    AutomationEnrollmentRepository,
    AutomationJobRepository,
    AutomationRuleRepository,
)
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.schemas.automation_schema import (
    AutomationRuleCreate,
    AutomationRuleResponse,
    AutomationRuleUpdate,
    AutomationStats,
    EnrollCustomersRequest,
    EnrollFromProfileRequest,
)
from app.services.activity_service import ActivityService
from app.services.automation_service import AutomationService

router = APIRouter(prefix="/automations", tags=["automations"])


def _get_service(db: AsyncIOMotorDatabase) -> AutomationService:
    return AutomationService(
        rule_repo=AutomationRuleRepository(db),
        enrollment_repo=AutomationEnrollmentRepository(db),
        job_repo=AutomationJobRepository(db),
        customer_repo=CustomerRepository(db),
        oauth_token_repo=OAuthTokenRepository(db),
        activity_service=ActivityService(activity_repo=ActivityRepository(db)),
        deal_repo=DealRepository(db),
    )


def _rule_response(rule: dict) -> AutomationRuleResponse:
    payload = dict(rule)
    stats_raw = payload.pop("stats", {}) or {}
    payload["steps"] = payload.get("steps") or []
    payload["conditions"] = payload.get("conditions") or []
    payload["safety"] = payload.get("safety") or {}
    payload["stats"] = AutomationStats(**stats_raw)
    return AutomationRuleResponse(**payload)


# ─── CRUD ─────────────────────────────────────────────────────────────────────

@router.post("/", response_model=AutomationRuleResponse, status_code=status.HTTP_201_CREATED)
async def create_automation(
    payload: AutomationRuleCreate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> AutomationRuleResponse:
    rule = await _get_service(db).create_rule(
        organization_id=auth.organization_id,
        created_by=auth.user_id,
        payload=payload,
    )
    return _rule_response(rule)


@router.get("/", response_model=list[AutomationRuleResponse])
async def list_automations(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[AutomationRuleResponse]:
    rules = await _get_service(db).list_rules(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return [_rule_response(r) for r in rules]


@router.get("/{rule_id}", response_model=AutomationRuleResponse)
async def get_automation(
    rule_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> AutomationRuleResponse:
    try:
        rule = await _get_service(db).get_rule(
            rule_id=rule_id,
            organization_id=auth.organization_id,
            actor_id=auth.user_id,
            role=auth.role,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _rule_response(rule)


@router.patch("/{rule_id}", response_model=AutomationRuleResponse)
async def update_automation(
    rule_id: str,
    payload: AutomationRuleUpdate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> AutomationRuleResponse:
    try:
        rule = await _get_service(db).update_rule(
            rule_id=rule_id,
            organization_id=auth.organization_id,
            actor_id=auth.user_id,
            role=auth.role,
            payload=payload,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _rule_response(rule)


@router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_automation(
    rule_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> Response:
    deleted = await _get_service(db).delete_rule(
        rule_id=rule_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Automation rule not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ─── Activation / Pause ───────────────────────────────────────────────────────

@router.post("/{rule_id}/activate", response_model=AutomationRuleResponse)
async def activate_automation(
    rule_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> AutomationRuleResponse:
    try:
        rule = await _get_service(db).activate_rule(
            rule_id=rule_id,
            organization_id=auth.organization_id,
            actor_id=auth.user_id,
            role=auth.role,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _rule_response(rule)


@router.post("/{rule_id}/pause", response_model=AutomationRuleResponse)
async def pause_automation(
    rule_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> AutomationRuleResponse:
    try:
        rule = await _get_service(db).pause_rule(
            rule_id=rule_id,
            organization_id=auth.organization_id,
            actor_id=auth.user_id,
            role=auth.role,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _rule_response(rule)


# ─── Enrollment ───────────────────────────────────────────────────────────────

@router.post("/{rule_id}/enroll", status_code=status.HTTP_200_OK)
async def enroll_customers(
    rule_id: str,
    payload: EnrollCustomersRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> dict:
    try:
        result = await _get_service(db).enroll_customers(
            rule_id=rule_id,
            organization_id=auth.organization_id,
            created_by=auth.user_id,
            actor_id=auth.user_id,
            role=auth.role,
            customer_ids=payload.customer_ids,
            start_step=payload.start_step,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return result


@router.post("/enroll-customer", status_code=status.HTTP_200_OK)
async def enroll_customer_from_profile(
    payload: EnrollFromProfileRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> dict:
    """Enroll a single customer from their profile page."""
    try:
        result = await _get_service(db).enroll_customers(
            rule_id=payload.rule_id,
            organization_id=auth.organization_id,
            created_by=auth.user_id,
            actor_id=auth.user_id,
            role=auth.role,
            customer_ids=[payload.customer_id],
            start_step=payload.start_step,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return result

