from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # بيئة التشغيل: development | production
    environment: Literal["development", "production"] = "development"

    database_url: str
    redis_url: str = "redis://localhost:6379/0"
    secret_key: str
    encryption_key: str
    access_token_minutes: int = 30
    upload_dir: str = "uploads"
    timezone: str = "Asia/Damascus"
    max_consecutive_admin_days: int = 3
    contract_admin_leave_wait_months: int = 3

    # إعدادات الأمان و CORS و Rate Limiting
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:3000,http://127.0.0.1:3000"
    )
    trust_proxy_headers: bool = False
    rate_limit_enabled: bool = True
    rate_limit_login_per_min: int = 10
    rate_limit_api_per_min: int = 180
    max_upload_mb: int = 16

    # Attendance Platform API
    attendance_api_base_url: str = "https://attendancehoms.moad.gov.sy"
    attendance_api_token: str | None = None
    attendance_api_department_id: int | None = None
    attendance_api_direct_only: bool = False
    attendance_api_verify_ssl: bool = True
    attendance_sync_enabled: bool = True
    attendance_sync_interval_minutes: int = 10
    attendance_sync_lookback_days: int = 2

    @field_validator("attendance_api_department_id", "attendance_api_token", mode="before")
    @classmethod
    def _empty_str_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
