from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.database import get_db
from app.core.constants import UserRole
from app.core.dependencies import AuthContext, get_auth_context, require_roles
from app.repositories.company_repo import CompanyRepository
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.schemas.company_schema import CompanyCreate, CompanyResponse, CompanyUpdate
from app.services.company_service import CompanyService


router = APIRouter(prefix="/companies", tags=["companies"])


def get_service(db: AsyncIOMotorDatabase) -> CompanyService:
    return CompanyService(
        company_repo=CompanyRepository(db),
        customer_repo=CustomerRepository(db),
        deal_repo=DealRepository(db),
    )


@router.post("/", response_model=CompanyResponse, status_code=status.HTTP_201_CREATED)
async def create_company(
    payload: CompanyCreate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> CompanyResponse:
    company = await get_service(db).create_company(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        payload=payload,
    )
    return CompanyResponse(**company)


@router.get("/", response_model=list[CompanyResponse])
async def list_companies(
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> list[CompanyResponse]:
    companies = await get_service(db).list_companies(
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return [CompanyResponse(**company) for company in companies]


@router.patch("/{company_id}", response_model=CompanyResponse)
async def update_company(
    company_id: str,
    payload: CompanyUpdate,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> CompanyResponse:
    updated = await get_service(db).update_company(
        company_id=company_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
        payload=payload,
    )
    return CompanyResponse(**updated)


@router.delete(
    "/{company_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    response_model=None,
)
async def delete_company(
    company_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: AsyncIOMotorDatabase = Depends(get_db),
    _: AuthContext = Depends(require_roles(UserRole.ADMIN, UserRole.SALES)),
) -> Response:
    await get_service(db).delete_company(
        company_id=company_id,
        organization_id=auth.organization_id,
        actor_id=auth.user_id,
        role=auth.role,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
