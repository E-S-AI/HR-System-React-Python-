from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.labels_ar import ASSIGNMENT_ACTION_LABELS_AR, label_for
from app.core.text import clean_text, to_ascii_digits


def _blank(v):
    v = clean_text(v) if isinstance(v, str) else v
    return v


def _blank_digits(v):
    """نص يُستخدم كرقم (رقم قرار، سنة تخرج...): ننظفه ثم نحوّل أرقامه العربية إلى 0-9."""
    v = _blank(v)
    return to_ascii_digits(v) if isinstance(v, str) else v


class QualificationPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    qualification_level: str | None = Field(default=None, max_length=100)
    specialization: str | None = Field(default=None, max_length=150)
    issuing_institution: str | None = Field(default=None, max_length=150)
    graduation_year: str | None = Field(default=None, max_length=20)
    is_hiring_qualification: bool | None = None
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator("graduation_year", mode="before")
    @classmethod
    def blank_digits(cls, v):
        return _blank_digits(v)

    @field_validator(
        "qualification_level", "specialization", "issuing_institution", "notes",
        mode="before",
    )
    @classmethod
    def blank_to_none(cls, v):
        return _blank(v)


class TrainingPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    course_name: str | None = Field(default=None, max_length=200)
    training_provider: str | None = Field(default=None, max_length=150)
    course_date: str | None = Field(default=None, max_length=50)
    duration_text: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator("course_date", mode="before")
    @classmethod
    def blank_digits(cls, v):
        return _blank_digits(v)

    @field_validator(
        "course_name", "training_provider", "duration_text", "notes", mode="before"
    )
    @classmethod
    def blank_to_none(cls, v):
        return _blank(v)


class AssignmentInput(BaseModel):
    """بدء تكليف أو تجديده."""

    model_config = ConfigDict(extra="forbid")

    start_date: date
    end_date: date | None = None
    duration_text: str | None = Field(default=None, max_length=100)
    assigned_position_or_unit: str | None = Field(default=None, max_length=200)
    decision_number: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("decision_number", mode="before")
    @classmethod
    def blank_digits(cls, v):
        return _blank_digits(v)

    @field_validator(
        "duration_text", "assigned_position_or_unit", "notes", mode="before"
    )
    @classmethod
    def blank_to_none(cls, v):
        return _blank(v)

    @model_validator(mode="after")
    def check_dates(self):
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("تاريخ الانتهاء قبل تاريخ البدء")
        return self


class AssignmentEnd(BaseModel):
    model_config = ConfigDict(extra="forbid")

    end_date: date
    decision_number: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("decision_number", mode="before")
    @classmethod
    def blank_digits(cls, v):
        return _blank_digits(v)

    @field_validator("notes", mode="before")
    @classmethod
    def blank_to_none(cls, v):
        return _blank(v)


class AssignmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: int
    sequence_number: int
    action_type: str
    action_type_label_ar: str | None = None
    start_date: date
    end_date: date | None
    duration_text: str | None
    assigned_position_or_unit: str | None
    decision_number: str | None
    is_current: bool
    notes: str | None
    has_decision_pdf: bool = False
    created_by_hr_id: int
    created_at: datetime

    @model_validator(mode="after")
    def fill_label(self):
        self.action_type_label_ar = label_for(self.action_type, ASSIGNMENT_ACTION_LABELS_AR)
        return self

    @model_validator(mode="before")
    @classmethod
    def derive_has_pdf(cls, data):
        if not isinstance(data, dict):
            path = getattr(data, "decision_pdf_path", None)
            return {
                k: getattr(data, k)
                for k in (
                    "id", "employee_id", "sequence_number", "action_type",
                    "start_date", "end_date", "duration_text",
                    "assigned_position_or_unit", "decision_number", "is_current",
                    "notes", "created_by_hr_id", "created_at",
                )
            } | {"has_decision_pdf": bool(path)}
        return data