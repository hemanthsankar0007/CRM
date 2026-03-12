from __future__ import annotations

import asyncio

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import close_mongo_connection, connect_to_mongo, ensure_indexes

settings = get_settings()

#creates fastapi server instance
app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    docs_url="/docs",
    redoc_url="/redoc",
)

allowed_origins = sorted(
    {
        str(settings.FRONTEND_URL),
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    }
)


# To let frontend talk to backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

#runs when server starts up , then we connect the backend to mongo DB , also starts a background worker
@app.on_event("startup")
async def on_startup() -> None:
    await connect_to_mongo()
    await ensure_indexes()
    app.state.automation_worker_task = None
    if settings.RUN_AUTOMATION_WORKER_IN_API:
        # Optional local convenience only; production should run dedicated worker process.
        import app.workers.automation_worker as _aw

        app.state.automation_worker_task = asyncio.create_task(_aw.run_loop())


@app.on_event("shutdown")
async def on_shutdown() -> None:
    task = getattr(app.state, "automation_worker_task", None)
    if task is not None:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
    await close_mongo_connection()


@app.exception_handler(ValueError)
async def value_error_handler(_: Request, exc: ValueError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"error": {"code": "bad_request", "message": str(exc)}},
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(_: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": "http_error", "message": exc.detail}},
    )


@app.get("/health", tags=["health"])
async def health_check() -> dict:
    return {"status": "ok", "service": settings.APP_NAME, "env": settings.APP_ENV}

# includes all apis
app.include_router(api_router)
