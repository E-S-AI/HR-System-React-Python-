from __future__ import annotations
import argparse
import base64
from email.mime import base
import json
import sys
from dataclasses import dataclass

import requests


@dataclass
class CheckResult:
    code: str
    name: str
    status: str  # PASS | FAIL | WARN | SKIP
    detail: str


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def run_audit(host: str, phone: str | None, password: str | None, pin: str | None) -> int:
    base = host.rstrip("/")
    results: list[CheckResult] = []
    sess = requests.Session()

    def add(code: str, name: str, status: str, detail: str) -> None:
        results.append(CheckResult(code, name, status, detail))

    # 0) التحقق من عمل الخادم
    try:
        r = sess.get(f"{base}/health", timeout=5)
        if r.status_code != 200:
            print(f"[!] الخادم لم يستجب بـ 200 على /health (الحالة: {r.status_code})")
            return 2
    except Exception as exc:
        print(f"[!] تعذّر الاتصال بالخادم {base}: {exc}")
        return 2

    # 1) فحص Security Headers
    required_headers = [
        "x-content-type-options",
        "x-frame-options",
        "referrer-policy",
        "permissions-policy",
        "content-security-policy",
    ]
    missing = [h for h in required_headers if h not in {k.lower() for k in r.headers.keys()}]
    if not missing:
        add("SEC-01", "Security Headers", "PASS", "جميع ترويسات الحماية الأساسية مفعّلة.")
    else:
        add("SEC-01", "Security Headers", "FAIL", f"ترويسات ناقصة: {', '.join(missing)}")

    # 2) فحص تسريب معلومات قاعدة البيانات و Swagger
    r_db = sess.get(f"{base}/health/db", timeout=5)
    leaks_version = "version" in r_db.text.lower() or "postgresql" in r_db.text.lower()
    r_docs = sess.get(f"{base}/docs", timeout=5)
    if leaks_version:
        add("SEC-02", "Info Disclosure (/health/db)", "FAIL", "المسار /health/db يكشف إصدار PostgreSQL.")
    elif r_docs.status_code == 200:
        add(
            "SEC-02",
            "Info Disclosure (/docs & /health/db)",
            "WARN",
            "/health/db آمن، لكن /docs مفتوح (طبيعي في development؛ تأكد من ENVIRONMENT=production عند النشر).",
        )
    else:
        add("SEC-02", "Info Disclosure (/docs & /health/db)", "PASS", "/docs مغلق و /health/db لا يكشف الإصدار.")

    # 3) فحص منع الوصول بدون مصادقة لجميع المسارات الحساسة
    protected_paths = [
        "/auth/me",
        "/employees",
        "/users",
        "/audit-logs",
        "/leave-requests",
        "/leave-requests/export.xlsx",
        "/documents",
        "/attendance/me",
    ]
    exposed = []
    for p in protected_paths:
        rp = sess.get(f"{base}{p}", timeout=5)
        if rp.status_code != 401:
            exposed.append(f"{p} -> {rp.status_code}")
    if not exposed:
        add("SEC-03", "Unauthenticated Access Control", "PASS", f"كل المسارات الحساسة ({len(protected_paths)}) محمية بـ 401.")
    else:
        add("SEC-03", "Unauthenticated Access Control", "FAIL", f"مسارات لم ترجع 401: {', '.join(exposed)}")

    # 4) اختبار تزوير JWT وهجوم alg=none
    none_header = b64url(json.dumps({"alg": "none", "typ": "JWT"}).encode())
    fake_payload = b64url(json.dumps({"sub": "1", "scope": "full", "exp": 9999999999}).encode())
    forged_tokens = [
        f"{none_header}.{fake_payload}.",
        f"{none_header}.{fake_payload}.invalidsignature",
        "not.a.jwt",
    ]
    jwt_leaked = False
    for tok in forged_tokens:
        rj = sess.get(f"{base}/auth/me", headers={"Authorization": f"Bearer {tok}"}, timeout=5)
        if rj.status_code != 401:
            jwt_leaked = True
            break
    if not jwt_leaked:
        add("SEC-04", "JWT Tampering & alg=none", "PASS", "تم رفض جميع التوكنات المزوّرة بـ 401.")
    else:
        add("SEC-04", "JWT Tampering & alg=none", "FAIL", "تم قبول توكن مزوّر أو غير موقع!")

    # 5) اختبار SQL Injection على تسجيل الدخول
    sqli_payloads = [
        "' OR '1'='1",
        "0947565887' OR 1=1 --",
        "'; DROP TABLE users; --",
    ]
    sqli_500 = []
    for pl in sqli_payloads:
        rs = sess.post(
            f"{base}/auth/login",
            json={"phone_number": pl, "password": "' OR '1'='1", "pin": "000000"},
            timeout=5,
        )
        if rs.status_code in (200, 500):
            sqli_500.append(f"{pl} -> {rs.status_code}")
    if not sqli_500:
        add("SEC-05", "SQL Injection (Login)", "PASS", "لم يحدث أي تجاوز أو خطأ خادم 500 مع حمولات SQLi.")
    else:
        add("SEC-05", "SQL Injection (Login)", "FAIL", f"سلوك مريب: {', '.join(sqli_500)}")

    # 6) اختبار Path Traversal
    trav_paths = [
        "/documents/..%2F..%2F.env/file",
        "/leave-forms/..%2F..%2F.env",
    ]
    trav_ok = True
    for tp in trav_paths:
        rt = sess.get(f"{base}{tp}", timeout=5)
        if rt.status_code == 200 or "SECRET_KEY" in rt.text:
            trav_ok = False
    if trav_ok:
        add("SEC-06", "Path Traversal Protection", "PASS", "محاولات اختراق المسارات مرفوضة بالكامل.")
    else:
        add("SEC-06", "Path Traversal Protection", "FAIL", "تم الوصول لملف خارج المجلد المسموح!")

    
    # 7) اختبار Oversized Upload DoS (على اتصال مستقل مغلق)
    r_big = requests.post(
        f"{base}/documents",
        headers={
             "Content-Length": str(50 * 1024 * 1024),
             "Content-Type": "application/octet-stream",
             "Connection": "close",
         },
         data=b"",
         timeout=5,
     )
    if r_big.status_code == 413:
        add("SEC-07", "Oversized Payload Guard (413)", "PASS", "تم رفض الطلبات الضخمة فورياً برمز 413 قبل استهلاك الذاكرة.")
    else:
        add("SEC-07", "Oversized Payload Guard (413)", "WARN", f"أعاد الحالة {r_big.status_code} بدلاً من 413 (تأكد من تفعيل SecurityHardeningMiddleware).")

    # الاختبارات المصادق عليها (إذا تم تمرير حساب موظف عادي)
    token: str | None = None
    if phone and password and pin:
        r_login = sess.post(
            f"{base}/auth/login",
            json={"phone_number": phone, "password": password, "pin": pin, "portal": "employee"},
            timeout=10,
        )
        if r_login.status_code == 200:
            token = r_login.json().get("access_token")
        else:
            add(
                "SEC-08",
                "Authenticated Tests Setup",
                "WARN",
                f"فشل دخول حساب الاختبار ({r_login.status_code})؛ تم تخطي اختبارات RBAC/IDOR/Logout.",
            )

    if token:
        auth_h = {"Authorization": f"Bearer {token}"}

        # 8) عزل البوابة (موظف يحاول الدخول من بوابة الإدارة)
        r_portal = sess.post(
            f"{base}/auth/login",
            json={"phone_number": phone, "password": password, "pin": pin, "portal": "staff"},
            timeout=10,
        )
        if r_portal.status_code == 403:
            add("SEC-08", "Portal Isolation (Employee -> Staff)", "PASS", "تم منع الموظف من دخول بوابة الإدارة بـ 403.")
        else:
            add("SEC-08", "Portal Isolation (Employee -> Staff)", "FAIL", f"الحالة المتوقعة 403 لكن عاد {r_portal.status_code}.")

        # 9) تصعيد الصلاحيات (RBAC / IDOR) — موظف يحاول الوصول لمسارات الأدمن و HR
        admin_endpoints = [
            ("GET", "/audit-logs"),
            ("GET", "/users"),
            ("GET", "/employees"),
            ("GET", "/leave-requests"),
            ("GET", "/leave-requests/export.xlsx"),
            ("GET", "/exports/logs"),
        ]
        escalations = []
        for method, ep in admin_endpoints:
            re_resp = sess.request(method, f"{base}{ep}", headers=auth_h, timeout=5)
            if re_resp.status_code not in (403, 404):
                escalations.append(f"{ep} -> {re_resp.status_code}")
        if not escalations:
            add("SEC-09", "RBAC & Privilege Escalation", "PASS", f"تم صدّ الموظف عن جميع مسارات الإدارة ({len(admin_endpoints)}) بـ 403.")
        else:
            add("SEC-09", "RBAC & Privilege Escalation", "FAIL", f"ثغرة تصعيد صلاحيات: {', '.join(escalations)}")

        # 10) فحص رسائل الخطأ العربية (عدم تسريب Traceback أو إنجليزي)
        r_err = sess.get(f"{base}/leave-requests/99999999", headers=auth_h, timeout=5)
        low_txt = r_err.text.lower()
        if any(tok in low_txt for tok in ("traceback", "sqlalchemy", "psycopg", "localhost", ":8000")):
            add("SEC-10", "Error Message Sanitization", "FAIL", "تم تسريب تفاصيل تقنية في رسالة الخطأ!")
        else:
            add("SEC-10", "Error Message Sanitization", "PASS", f"رسائل الخطأ عربية ونظيفة (HTTP {r_err.status_code}).")

        # 11) اختبار إبطال التوكن عند تسجيل الخروج (JWT Logout Revocation)
        r_out = sess.post(f"{base}/auth/logout", headers=auth_h, timeout=5)
        r_after = sess.get(f"{base}/auth/me", headers=auth_h, timeout=5)
        if r_out.status_code in (200, 204) and r_after.status_code == 401:
            add("SEC-11", "JWT Revocation on Logout", "PASS", "أُبطل التوكن فوراً بعد /auth/logout وعاد /auth/me بـ 401.")
        elif r_out.status_code == 404:
            add("SEC-11", "JWT Revocation on Logout", "FAIL", "مسار /auth/logout غير مفعّل بعد.")
        else:
            add(
                "SEC-11",
                "JWT Revocation on Logout",
                "FAIL",
                f"التوكن ما زال يعمل بعد تسجيل الخروج! (logout={r_out.status_code}, /me={r_after.status_code})",
            )
    elif not (phone and password and pin):
        add("SEC-08..11", "Authenticated RBAC/IDOR/Logout", "SKIP", "مرّر --phone --password --pin لتشغيل هذه الاختبارات.")

    # 12) اختبار Rate Limiting على /auth/login (يُنفّذ أخيراً حتى لا يحظر بقية الاختبارات)
    hit_429 = False
    for i in range(15):
        rl = sess.post(
            f"{base}/auth/login",
            json={"phone_number": "0900000000", "password": f"wrong_{i}", "pin": "000000"},
            headers={"X-Forwarded-For": f"10.0.0.{i}"},  # اختبار منع تزوير IP
            timeout=5,
        )
        if rl.status_code == 429:
            hit_429 = True
            break
    if hit_429:
        add("SEC-12", "Brute-Force Rate Limiting & IP Spoof Guard", "PASS", "تفعّل الحظر (429) بنجاح ولم ينجح تزوير X-Forwarded-For.")
    else:
        add("SEC-12", "Brute-Force Rate Limiting & IP Spoof Guard", "FAIL", "أرسلنا 15 محاولة دخول سريعة دون الحصول على 429!")

    # طباعة التقرير النهائي
    print("\n" + "=" * 78)
    print(f"تقرير الفحص الأمني الآلي — {base}")
    print("=" * 78)
    fails = 0
    for item in results:
        icon = {"PASS": "[PASS]", "FAIL": "[FAIL]", "WARN": "[WARN]", "SKIP": "[SKIP]"}[item.status]
        if item.status == "FAIL":
            fails += 1
        print(f"{icon} {item.code:10} | {item.name:42} | {item.detail}")
    print("=" * 78)
    passed = sum(1 for x in results if x.status == "PASS")
    warns = sum(1 for x in results if x.status == "WARN")
    print(f"النتيجة: PASS={passed} | WARN={warns} | FAIL={fails}")
    return 1 if fails > 0 else 0


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="HRMS Automated Security Audit")
    p.add_argument("--host", default="http://127.0.0.1:8000", help="Backend URL")
    p.add_argument("--phone", default=None, help="Regular employee phone (optional)")
    p.add_argument("--password", default=None, help="Regular employee password (optional)")
    p.add_argument("--pin", default=None, help="Regular employee 6-digit PIN (optional)")
    args = p.parse_args()
    sys.exit(run_audit(args.host, args.phone, args.password, args.pin))
