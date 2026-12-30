import sys
import requests
from gevent.lock import Semaphore
from locust import HttpUser, between, events, task

# ضع بيانات موظف حقيقي (ليس إدارياً أو مديراً): أرقام إنجليزية 0-9 فقط
PHONE = "0947565887"
PASSWORD = "00000000"
PIN = "097927"  # 6 أرقام إنجليزية بالضبط

_TOKEN_LOCK = Semaphore()
_SHARED_TOKEN: str | None = None
_AUTH_ERROR: str | None = None


@events.test_start.add_listener
def _reset_token(environment, **kwargs):
    global _SHARED_TOKEN, _AUTH_ERROR
    _SHARED_TOKEN = None
    _AUTH_ERROR = None


def get_token(host: str) -> str:
    global _SHARED_TOKEN, _AUTH_ERROR
    with _TOKEN_LOCK:
        if _SHARED_TOKEN:
            return _SHARED_TOKEN
        if _AUTH_ERROR:
            raise RuntimeError(_AUTH_ERROR)

        r = requests.post(
            f"{host.rstrip('/')}/auth/login",
            json={
                "phone_number": PHONE.strip(),
                "password": PASSWORD,
                "pin": PIN.strip(),
                "portal": "employee",
            },
            timeout=15,
        )
        if r.status_code != 200:
            _AUTH_ERROR = f"فشل تسجيل الدخول ({r.status_code}): {r.text}"
            print("\n>>>", _AUTH_ERROR, "\n", file=sys.stderr, flush=True)
            raise RuntimeError(_AUTH_ERROR)

        _SHARED_TOKEN = r.json()["access_token"]
        return _SHARED_TOKEN


class EmployeeUser(HttpUser):
    wait_time = between(1, 3)

    def on_start(self):
        token = get_token(self.host)
        self.headers = {"Authorization": f"Bearer {token}"}

    @task(3)
    def me(self):
        self.client.get("/auth/me", headers=self.headers)

    @task(3)
    def my_leaves(self):
        self.client.get("/leave-requests/mine", headers=self.headers)

    @task(2)
    def my_balances(self):
        self.client.get("/leave-balances/me", headers=self.headers)

    @task(2)
    def my_attendance(self):
        self.client.get("/attendance/me", headers=self.headers)

    @task(1)
    def documents(self):
        self.client.get("/documents", headers=self.headers)