from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.text import to_ascii_digits


class UserCreate(BaseModel):
    employee_id: int
    password: str = Field(min_length=8, max_length=128)
    phone_number: str | None = None  # الافتراضي: هاتف الموظف


class UserCreated(BaseModel):
    id: int
    phone_number: str
    employee_id: int | None
    static_pin: str  # يظهر مرة واحدة فقط


class PasswordReset(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)


class PhoneUpdate(BaseModel):
    phone_number: str = Field(min_length=7, max_length=30)
    sync_employee_phone: bool = True

    @field_validator("phone_number", mode="before")
    @classmethod
    def _clean_phone(cls, v):
        if isinstance(v, str):
            return to_ascii_digits(v).strip()
        return v


class PinResetResponse(BaseModel):
    static_pin: str  # يظهر مرة واحدة فقط


class StatusUpdate(BaseModel):
    is_active: bool


class UserDeleteResult(BaseModel):
    id: int
    mode: Literal["hard_deleted", "archived_unlinked"]
    message: str


class UserRead(BaseModel):
    id: int
    phone_number: str
    employee_id: int | None
    employee_name: str | None = None
    employee_code: str | None = None
    is_active: bool
    locked_until: datetime | None
    last_login_at: datetime | None
    roles: list[str]


class StaffCreate(BaseModel):
    phone_number: str
    password: str = Field(min_length=8, max_length=128)
    role_code: Literal["CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR"]
    employee_id: int | None = None
    org_unit_id: int | None = None
    governorate_code: str | None = None
    include_sub_units: bool = True

    @model_validator(mode="after")
    def _validate_directorate_scope(self):
        self.governorate_code = (self.governorate_code or "").strip() or None
        if (
            self.role_code == "DIRECTORATE_HR"
            and self.org_unit_id is None
            and self.governorate_code is None
        ):
            raise ValueError(
                "يجب تحديد المديرية (الوحدة التنظيمية) أو المحافظة عند إنشاء حساب موارد بشرية فرعية"
            )
        return self


class BulkUserCreateRequest(BaseModel):
    password_mode: Literal["shared", "random"] = "random"
    shared_password: str | None = Field(default=None, min_length=8, max_length=128)
    governorate_code: str | None = None
    org_unit_id: int | None = None
    include_sub_units: bool = True
    limit: int = Field(default=500, ge=1, le=1000)
    dry_run: bool = False

    @model_validator(mode="after")
    def _check_mode(self):
        self.governorate_code = (self.governorate_code or "").strip() or None
        if self.password_mode == "shared" and not self.shared_password:
            raise ValueError("يجب إدخال كلمة المرور المبدئية عند اختيار وضع كلمة المرور الموحدة")
        return self


class BulkSkippedItem(BaseModel):
    employee_id: int
    employee_code: str | None = None
    full_name: str
    phone_number: str | None = None
    reason: str


class BulkUserCreateResult(BaseModel):
    dry_run: bool
    eligible_count: int
    created_count: int
    skipped_count: int
    skipped: list[BulkSkippedItem] = []
    excel_base64: str | None = None
    filename: str | None = None
