# Centralized HRMS - Monorepo Context & Rules

## 1. Project Structure
- `backend/`: FastAPI + Async SQLAlchemy 2.x + PostgreSQL + Pydantic v2 + Alembic (100% COMPLETE — DO NOT SCAN OR MODIFY UNLESS EXPLICITLY ASKED).
- `frontend/`: React 18+ (Vite + TypeScript) + Tailwind CSS (RTL Arabic-first) + React Router v6 + Axios + Lucide Icons.

## 2. Backend Summary (100% DONE — Reference Only)
- **Base URL**: `http://localhost:8000`
- **Language & Error Contract**:
  - Every API response keeps English codes (`status`, `action_type`, `transaction_type`, `final_system_status`) AND provides companion Arabic labels (`*_label_ar`).
  - `GET /lookups/labels` returns all code-to-Arabic label dictionaries (`leave_status`, `leave_action`, `transaction_type`, `entry_source`, `import_status`, `import_error_type`, `assignment_action`, `attendance_status`, `attendance_source`, `attendance_sync_source`, `audit_action`).
  - `GET /lookups/employee-field-values/{field}` returns distinct values for combo-box autocomplete.
  - Validation errors (HTTP 422) return `{"detail": "رسالة مجمعة", "errors": [{"field": "...", "label": "...", "message": "..."}]}`.
  - HTTPExceptions (401/403/404/409/422/500) always return `{"detail": "رسالة عربية"}`.
- **Auth & Roles (`/auth`, `/users`)**:
  - Roles: `CENTRAL_ADMIN`, `CENTRAL_HR`, `DIRECTORATE_HR`, `EMPLOYEE`.
  - Login (`POST /auth/login`): accepts `{phone_number, password, pin?, otp?}`. Employees use 6-digit `pin`; HR/Admin use 6-digit Google Authenticator `otp`.
  - 2FA Setup (`POST /auth/2fa/setup`, `POST /auth/2fa/verify`) for HR/Admin first-time setup.
  - Current user profile: `GET /auth/me`.
- **Core Routers Available**:
  - `/dashboard/summary` (KPIs & alerts)
  - `/org-units` (5-level hierarchy tree)
  - `/lookups/governorates`, `/lookups/appointment-categories`, `/lookups/leave-types`, `/lookups/labels`, `/lookups/employee-field-values/{field}`
  - `/employees` (CRUD, Arabic search, `sort_by=id|name`, `/pending-code-completion`, `/{id}/complete-code`, `/{id}/change-logs`)
  - `/employees/{id}/qualifications`, `/employees/{id}/trainings`, `/employees/{id}/assignments`
  - `/imports` (preview, errors export, commit) & `/exports` (filtered Excel/CSV export)
  - `/work-schedules` & `/public-holidays`
  - `/leave-balances` (`/me`, `/grant-year`, `/adjust`, `/{id}/transactions`)
  - `/leave-requests` (`/mine`, submit, `/{id}/paper` upload within 72h, `/{id}/approve`, `/{id}/reject`, `/{id}/cancel`, `/hr-decisions` for direct HR leaves `UNPAID, SICK, MARRIAGE, DEATH, HAJJ`)
  - `/leave-forms` (PDF templates upload/split/download)
  - `/attendance` (`/devices`, `/import` 7-column Excel/CSV, `/records`, `/unmapped`, `/link-user`, `/records/{id}/review`, `/re-evaluate`, `/sync-logs`)
  - `/audit-logs` (`CENTRAL_ADMIN` only)

## 3. Frontend Architecture & Rules (`frontend/`)
- **RTL & Typography**: `<html lang="ar" dir="rtl">`, font family `Cairo` (Google Fonts), all UI labels, tables, buttons, and toasts in Arabic.
- **Digits**: Always display and send ASCII digits (`0-9`).
- **API Client (`src/lib/api.ts`)**: Single Axios instance reading `import.meta.env.VITE_API_URL || "http://localhost:8000"`, attaching `Authorization: Bearer <token>`, extracting Arabic error messages from `error.response?.data?.detail`.
- **Token Efficiency Rule**: When building a frontend page, read ONLY the relevant `backend/app/schemas/<module>.py` and `backend/app/api/<module>.py` if exact field names are needed. Never scan `backend/app/services/` or `backend/migrations/`.