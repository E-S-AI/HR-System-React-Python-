from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    redis_url: str = "redis://localhost:6379/0"
    secret_key: str
    encryption_key: str
    access_token_minutes: int = 30
    upload_dir: str = "uploads"
    timezone: str = "Asia/Damascus"
    max_consecutive_admin_days: int = 3
    contract_admin_leave_wait_months: int = 3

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


settings = Settings()
