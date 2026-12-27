from datetime import datetime

from pydantic import BaseModel, Field

from typing import Literal

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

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


class PinResetResponse(BaseModel):
    static_pin: str  # يظهر مرة واحدة فقط


class StatusUpdate(BaseModel):
    is_active: bool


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