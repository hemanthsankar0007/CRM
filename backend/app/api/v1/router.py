from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.routes import (
	ai,
	activities,
	automations,
	companies,
	customers,
	deals,
	emails,
	notifications,
	oauth,
	support,
	tasks,
	users,
)


api_router = APIRouter(prefix="/api/v1")
api_router.include_router(ai.router)
api_router.include_router(users.router)
api_router.include_router(customers.router)
api_router.include_router(companies.router)
api_router.include_router(deals.router)
api_router.include_router(tasks.router)
api_router.include_router(support.router)
api_router.include_router(emails.router)
api_router.include_router(activities.router)
api_router.include_router(notifications.router)
api_router.include_router(oauth.router)
api_router.include_router(automations.router)
