from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.constants import UserRole
from app.core.database import get_db
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.repositories.customer_repo import CustomerRepository
from app.repositories.support_repo import SupportRepository
from app.schemas.support_schema import SupportCaseCreate, SupportCaseResponse, SupportCaseUpdate
from app.services.support_service import SupportService


router = APIRouter(prefix="/support", tags=["support"])


def get_service(db: AsyncIOMotorDatabase) -> SupportService:
    return SupportService(
        support_repo=SupportRepository(db),
        customer_repo=CustomerRepository(db),
    )


@router.post("/", response_model=SupportCaseResponse, status_code=status.HTTP_201_CREATED)
async def create_support_case(
    payload: SupportCaseCreate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES, UserRole.SUPPORT)),
) -> SupportCaseResponse:
    case = await get_service(db).create_case(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        payload=payload,
    )
    return SupportCaseResponse(**case)


@router.get("/", response_model=list[SupportCaseResponse])
async def list_support_cases(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[SupportCaseResponse]:
    cases = await get_service(db).list_cases(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return [SupportCaseResponse(**item) for item in cases]


@router.patch("/{case_id}", response_model=SupportCaseResponse)
async def update_support_case(
    case_id: str,
    payload: SupportCaseUpdate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES, UserRole.SUPPORT)),
) -> SupportCaseResponse:
    updated = await get_service(db).update_case(
        case_id=case_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
        payload=payload,
    )
    return SupportCaseResponse(**updated)


@router.delete(
    "/{case_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    response_model=None,
)
async def delete_support_case(
    case_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES, UserRole.SUPPORT)),
) -> Response:
    await get_service(db).delete_case(
        case_id=case_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
