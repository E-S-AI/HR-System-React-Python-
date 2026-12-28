from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.labels_ar import (
    ACTION_LABELS_AR,
    ENTRY_SOURCE_LABELS_AR,
    STATUS_LABELS_AR,
    label_for,
)
from app.core.text import clean_text, to_ascii_digits


def _blank(v):
    return clean_text(v) if isinstance(v, str) else v


def _blank_digits(v):
    v = _blank(v)
    return to_ascii_digits(v) if isinstance(v, str) else v


class LeaveRequestCreate(BaseModel):
    leave_type_code: Literal["ADMIN", "HOURLY", "MISSION"]
    start_date: date
    end_date: date | None = None
    start_time: time | None = None
    end_time: time | None = None
    reason: str | None = Field(default=None, max_length=1000)

    @field_validator("reason", mode="before")
    @classmethod
    def blank_reason(cls, v):
        return _blank(v)

    @model_validator(mode="after")
    def check_dates(self):
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("تاريخ النهاية قبل تاريخ البداية")
        return self


class LeaveRequestRead(BaseModel):
    id: int
    employee_id: int
    employee_name: str
    employee_code: str | None
    leave_type_code: str
    leave_type_name_ar: str
    entry_source: str
    entry_source_label_ar: str | None = None
    start_date: date
    end_date: date
    start_time: time
    end_time: time
    duration_days: float
    duration_minutes: int
    reason: str | None
    status: str
    status_label_ar: str | None = None
    paper_uploaded: bool
    attachment_uploaded_at: datetime | None
    attachment_deadline_at: datetime | None
    org_unit_name: str | None = None
    manager_reviewer_id: int | None = None
    manager_reviewer_name: str | None = None
    manager_action_at: datetime | None = None
    manager_notes: str | None = None
    hr_reviewer_id: int | None
    hr_action_at: datetime | None
    hr_notes: str | None
    hr_decision_number: str | None
    created_at: datetime

    @model_validator(mode="after")
    def fill_labels(self):
        self.status_label_ar = label_for(self.status, STATUS_LABELS_AR)
        self.entry_source_label_ar = label_for(self.entry_source, ENTRY_SOURCE_LABELS_AR)
        return self


class ApproveRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=1000)
    decision_number: str | None = Field(default=None, max_length=100)

    @field_validator("decision_number", mode="before")
    @classmethod
    def blank_digits(cls, v):
        return _blank_digits(v)

    @field_validator("notes", mode="before")
    @classmethod
    def blank_notes(cls, v):
        return _blank(v)

class ManagerApproveRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("notes", mode="before")
    @classmethod
    def blank_notes(cls, v):
        return _blank(v)

class RejectRequest(BaseModel):
    notes: str = Field(min_length=3, max_length=1000)

    @field_validator("notes", mode="before")
    @classmethod
    def clean_notes(cls, v):
        return _blank(v)


class ApprovalLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_user_id: int | None
    from_status: str | None
    from_status_label_ar: str | None = None
    to_status: str
    to_status_label_ar: str | None = None
    action_type: str
    action_type_label_ar: str | None = None
    comment: str | None
    created_at: datetime

    @model_validator(mode="after")
    def fill_labels(self):
        self.from_status_label_ar = label_for(self.from_status, STATUS_LABELS_AR)
        self.to_status_label_ar = label_for(self.to_status, STATUS_LABELS_AR)
        self.action_type_label_ar = label_for(self.action_type, ACTION_LABELS_AR)
        return self


class ExpireResult(BaseModel):
    rejected: int

DECISION_LEAVE_TYPES = ("UNPAID", "SICK", "MARRIAGE", "DEATH", "HAJJ")


class HRDirectDecisionCreate(BaseModel):
    """إجازة بقرار تُسجَّل مباشرة من الموارد البشرية (معتمدة، دون خصم من الرصيد)."""

    employee_id: int = Field(gt=0)
    leave_type_code: Literal["UNPAID", "SICK", "MARRIAGE", "DEATH", "HAJJ"]
    start_date: date
    end_date: date
    hr_decision_number: str = Field(min_length=1, max_length=100)
    reason: str | None = Field(default=None, max_length=1000)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("hr_decision_number", mode="before")
    @classmethod
    def blank_digits(cls, v):
        return _blank_digits(v)

    @field_validator("reason", "notes", mode="before")
    @classmethod
    def strip_text(cls, v):
        return _blank(v)

    @model_validator(mode="after")
    def check_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("تاريخ النهاية قبل تاريخ البداية")
        if (self.end_date - self.start_date).days > 366:
            raise ValueError("مدة القرار لا تتجاوز سنة واحدة، سجّله على قرارين")
        return self
