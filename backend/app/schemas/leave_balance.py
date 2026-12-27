from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.labels_ar import TRANSACTION_LABELS_AR, label_for
from app.core.text import clean_text


class BalanceRead(BaseModel):
    id: int
    employee_id: int
    leave_type_code: str
    leave_type_name_ar: str
    year: int
    service_years_snapshot: float
    minutes_per_day: int
    entitled_minutes: int
    accrued_minutes: int = 0
    accrued_days: float = 0.0
    monthly_accrual_minutes: int = 0
    used_minutes: int
    reserved_minutes: int
    remaining_minutes: int
    remaining_days: float
    accrual_mode: str = "MONTHLY_CUMULATIVE"
    is_unlocked: bool = True
    unlock_date: date | None = None


class TransactionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    transaction_type: str
    transaction_type_label_ar: str | None = None
    delta_minutes: int
    notes: str | None
    created_by_user_id: int | None
    created_at: datetime

    @model_validator(mode="after")
    def fill_label(self):
        self.transaction_type_label_ar = label_for(self.transaction_type, TRANSACTION_LABELS_AR)
        return self


class GrantRequest(BaseModel):
    year: int = Field(ge=2000, le=2100)
    employee_id: int | None = None


class GrantResult(BaseModel):
    year: int
    created: int
    minutes_per_day: int


class RecalcRequest(BaseModel):
    employee_id: int
    year: int = Field(ge=2000, le=2100)


class AdjustRequest(BaseModel):
    employee_id: int
    year: int = Field(ge=2000, le=2100)
    delta_minutes: int = Field(ge=-200000, le=200000)
    notes: str = Field(min_length=5, max_length=255)

    @field_validator("notes", mode="before")
    @classmethod
    def clean_notes(cls, v):
        return clean_text(v) if isinstance(v, str) else v