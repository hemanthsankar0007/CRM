from __future__ import annotations

from functools import lru_cache

from pydantic import AnyHttpUrl, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.constants import Environment


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    APP_NAME: str = "KlyroCRM Backend"
    APP_ENV: Environment = Environment.LOCAL
    APP_VERSION: str = "1.0.0"
    RUN_AUTOMATION_WORKER_IN_API: bool = Field(default=False)

    MONGODB_URI: str = Field(..., description="MongoDB Atlas connection URI")
    MONGODB_DB_NAME: str = Field(default="launchos")

    JWT_SECRET: str = Field(..., min_length=32)
    JWT_ALGORITHM: str = Field(default="HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60 * 24)

    SES_REGION: str = Field(default="us-east-1")
    SES_FROM_ADDRESS: str = Field(default="notifications@klyrocrm.app")
    SQS_QUEUE_URL: str = Field(default="")
    AWS_ACCESS_KEY_ID: str = Field(default="")
    AWS_SECRET_ACCESS_KEY: str = Field(default="")
    PASSWORD_RESET_EXPIRE_MINUTES: int = Field(default=30)

    GOOGLE_CLIENT_ID: str = Field(default="")
    GOOGLE_CLIENT_SECRET: str = Field(default="")
    GOOGLE_REDIRECT_URI: str = Field(default="http://localhost:8010/api/v1/oauth/google/callback")

    GEMINI_API_KEY: str = Field(default="")
    GEMINI_MODEL: str = Field(default="gemini-2.5-flash")
    GEMINI_TIMEOUT_SECONDS: float = Field(default=30.0)
    AI_CACHE_TTL_SECONDS: int = Field(default=3600)  # 1 hour; set 0 to disable caching

    FRONTEND_URL: AnyHttpUrl = Field(default="http://localhost:5174")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
