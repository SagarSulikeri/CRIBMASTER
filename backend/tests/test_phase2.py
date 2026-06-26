"""
VOLVO Tool Crib Phase 2 - Backend tests for new modules
Covers: SuperAdmin, multi-tenant, assets+QR, calibrations, audits, downtime,
trainings, documents, notifications, exports, rate-limit lockout
"""
import io
import os
import time
import pytest
import requests
from datetime import datetime, timezone, timedelta

def _load_backend_url():
    v = os.environ.get("REACT_APP_BACKEND_URL")
    if v:
        return v
    try:
        with open("/app/frontend/.env") as f:
            for ln in f:
                if ln.startswith("REACT_APP_BACKEND_URL="):
                    return ln.split("=", 1)[1].strip()
    except Exception:
        pass
    raise RuntimeError("REACT_APP_BACKEND_URL not set")

BASE_URL = _load_backend_url().rstrip("/")
API = f"{BASE_URL}/api"


def _h(token, tenant=None):
    h = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    if tenant:
        h["X-Tenant-Id"] = tenant
    return h


@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{API}/auth/login", json={"employee_id": "ADMIN001", "password": "Admin@123"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def super_token():
    r = requests.post(f"{API}/auth/login", json={"employee_id": "SUPER001", "password": "Super@123"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["user"]["role"] == "SuperAdmin"
    return data["access_token"]


# --- Tenants ---
def test_list_tenants_has_default(admin_token):
    r = requests.get(f"{API}/tenants", headers=_h(admin_token))
    assert r.status_code == 200
    tenants = r.json()
    assert isinstance(tenants, list) and len(tenants) >= 1
    assert any(t["id"] == "tenant-volvo" for t in tenants)


def test_create_tenant_super_admin_only(admin_token, super_token):
    # admin (non super) should be 403
    payload = {"name": f"TEST_Plant_{int(time.time())}", "code": f"TST{int(time.time())%10000}", "description": "test"}
    r = requests.post(f"{API}/tenants", headers=_h(admin_token), json=payload)
    assert r.status_code == 403

    # super admin OK
    r2 = requests.post(f"{API}/tenants", headers=_h(super_token), json=payload)
    assert r2.status_code == 200, r2.text
    t = r2.json()
    assert t["code"] == payload["code"].upper()
    assert t["id"].startswith("tenant-")
    # cannot delete default
    d = requests.delete(f"{API}/tenants/tenant-volvo", headers=_h(super_token))
    assert d.status_code == 400


@pytest.fixture(scope="module")
def new_tenant_id(super_token):
    code = f"TT{int(time.time())%100000}"
    r = requests.post(f"{API}/tenants", headers=_h(super_token),
                      json={"name": f"TEST_Tenant_{code}", "code": code, "description": "iso"})
    assert r.status_code == 200
    return r.json()["id"]


def test_tenant_scoping_isolation(super_token, new_tenant_id):
    # In new tenant, items list should be empty
    r = requests.get(f"{API}/items", headers=_h(super_token, tenant=new_tenant_id))
    assert r.status_code == 200
    assert r.json() == []
    # Assets should also be empty
    r2 = requests.get(f"{API}/assets", headers=_h(super_token, tenant=new_tenant_id))
    assert r2.status_code == 200 and r2.json() == []


# --- Assets / QR ---
def test_assets_list_seeded(admin_token):
    r = requests.get(f"{API}/assets", headers=_h(admin_token))
    assert r.status_code == 200
    assets = r.json()
    assert len(assets) >= 10
    statuses = {a["calibration_status"] for a in assets}
    assert statuses.issubset({"Valid", "Due Soon", "Overdue", "Not Required"})
    for a in assets:
        assert "next_due_date" in a


@pytest.fixture(scope="module")
def created_asset_id(admin_token):
    code = f"TEST-AST-{int(time.time())}"
    payload = {
        "asset_type": "Machine", "asset_code": code, "name": "TEST_Machine_1",
        "calibration_required": True, "calibration_frequency_days": 180,
        "last_calibration_date": (datetime.now(timezone.utc) - timedelta(days=10)).isoformat()[:10],
        "purchase_value": 500000,
    }
    r = requests.post(f"{API}/assets", headers=_h(admin_token), json=payload)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["qr_code"].startswith("data:image/png;base64,")
    assert data["calibration_status"] == "Valid"
    # duplicate
    r2 = requests.post(f"{API}/assets", headers=_h(admin_token), json=payload)
    assert r2.status_code == 400
    return data["id"]


def test_asset_detail(admin_token, created_asset_id):
    r = requests.get(f"{API}/assets/{created_asset_id}", headers=_h(admin_token))
    assert r.status_code == 200
    body = r.json()
    assert "asset" in body and "calibrations" in body and "downtimes" in body


# --- Calibrations ---
def test_create_calibration(admin_token, created_asset_id):
    today = datetime.now(timezone.utc).isoformat()[:10]
    payload = {"asset_id": created_asset_id, "calibration_date": today, "certificate_no": "CERT-T1",
               "calibrated_by": "TEST Lab", "cost": 5000, "result": "Pass"}
    r = requests.post(f"{API}/calibrations", headers=_h(admin_token), json=payload)
    assert r.status_code == 200, r.text
    doc = r.json()
    assert doc["next_due_date"]  # auto-computed
    # invalid asset
    bad = {**payload, "asset_id": "not-existing"}
    r2 = requests.post(f"{API}/calibrations", headers=_h(admin_token), json=bad)
    assert r2.status_code == 404


# --- Audits ---
def test_audit_create_and_submit(admin_token):
    # need items
    items = requests.get(f"{API}/items", headers=_h(admin_token)).json()
    assert len(items) >= 2
    create = requests.post(f"{API}/audits", headers=_h(admin_token), json={
        "line": "EXC", "audit_date": datetime.now(timezone.utc).isoformat()[:10],
        "auditor_emp": "EMP005", "notes": "TEST audit"
    })
    assert create.status_code == 200
    aid = create.json()["id"]
    assert create.json()["status"] == "In Progress"
    submit = requests.post(f"{API}/audits/{aid}/submit", headers=_h(admin_token), json={
        "items": [
            {"item_id": items[0]["id"], "expected_qty": 10, "actual_qty": 10, "photo_url": "data:image/png;base64,iVBOR"},
            {"item_id": items[1]["id"], "expected_qty": 5, "actual_qty": 3, "remarks": "missing"},
        ]
    })
    assert submit.status_code == 200, submit.text
    body = submit.json()
    assert body["status"] == "Completed"
    assert body["matched"] == 1 and body["mismatched"] == 1
    assert body["total_items"] == 2


# --- Downtime ---
def test_downtimes_seeded(admin_token):
    r = requests.get(f"{API}/downtimes", headers=_h(admin_token))
    assert r.status_code == 200
    assert len(r.json()) >= 10


def test_downtime_create(admin_token):
    assets = requests.get(f"{API}/assets", headers=_h(admin_token)).json()
    machines = [a for a in assets if a.get("asset_type") == "Machine"]
    assert machines
    payload = {
        "machine_id": machines[0]["id"], "line": machines[0].get("line", "EXC"),
        "start_time": datetime.now(timezone.utc).isoformat(),
        "reason": "TEST downtime", "category": "Mechanical",
        "downtime_minutes": 45, "cost_impact": 1500,
    }
    r = requests.post(f"{API}/downtimes", headers=_h(admin_token), json=payload)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["machine_name"] == machines[0]["name"]
    assert d["machine_code"] == machines[0]["asset_code"]


# --- Trainings ---
def test_trainings_seeded(admin_token):
    r = requests.get(f"{API}/trainings", headers=_h(admin_token))
    assert r.status_code == 200
    assert len(r.json()) >= 15


def test_training_auto_expired(admin_token):
    past = (datetime.now(timezone.utc) - timedelta(days=400)).isoformat()[:10]
    valid_until = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()[:10]
    r = requests.post(f"{API}/trainings", headers=_h(admin_token), json={
        "employee_id": "EMP001", "training_name": "TEST_Old_Training",
        "category": "Safety", "date": past, "valid_until": valid_until, "status": "Completed"
    })
    assert r.status_code == 200
    assert r.json()["status"] == "Expired"


# --- Documents ---
def test_documents_crud(admin_token):
    r = requests.post(f"{API}/documents", headers=_h(admin_token), json={
        "name": "TEST_Doc", "category": "SOP", "description": "test",
        "file_url": "data:application/pdf;base64,JVBERi0xLjQK", "tags": ["test"]
    })
    assert r.status_code == 200
    did = r.json()["id"]
    lst = requests.get(f"{API}/documents", headers=_h(admin_token)).json()
    assert any(d["id"] == did for d in lst)
    dl = requests.delete(f"{API}/documents/{did}", headers=_h(admin_token))
    assert dl.status_code == 200 and dl.json().get("deleted") == 1


# --- Notifications ---
def test_notifications(admin_token):
    r = requests.get(f"{API}/notifications", headers=_h(admin_token))
    assert r.status_code == 200
    alerts = r.json()
    assert isinstance(alerts, list)
    if alerts:
        for a in alerts:
            assert a["severity"] in ("high", "medium", "low")
            assert a["type"] in ("stock", "calibration")


# --- Dashboard new KPIs ---
def test_dashboard_new_kpis(admin_token):
    r = requests.get(f"{API}/dashboard", headers=_h(admin_token))
    assert r.status_code == 200
    d = r.json()
    for k in ("assets_active", "cal_overdue", "cal_due_soon", "total_downtime_hours", "audits_done"):
        assert k in d["kpis"]
    assert "cost_per_machine" in d
    assert isinstance(d["cost_per_machine"], list)


# --- Exports ---
@pytest.mark.parametrize("path", ["inventory", "purchases", "issues", "assets"])
def test_excel_exports(admin_token, path):
    r = requests.get(f"{API}/export/{path}", headers=_h(admin_token))
    assert r.status_code == 200
    assert "spreadsheetml" in r.headers.get("content-type", "")
    assert "attachment" in r.headers.get("content-disposition", "").lower()
    # XLSX is a ZIP archive -> starts with PK\x03\x04
    assert r.content[:2] == b"PK"
    # confirm it opens
    try:
        from openpyxl import load_workbook
        load_workbook(io.BytesIO(r.content))
    except Exception as e:
        pytest.fail(f"Invalid xlsx for {path}: {e}")


# --- Rate-limit lockout ---
def test_rate_limit_lockout_and_reset():
    # Use a dedicated fake employee id to avoid locking out test users
    emp = f"FAKE{int(time.time())%100000}"
    for _ in range(5):
        r = requests.post(f"{API}/auth/login", json={"employee_id": emp, "password": "x"})
        assert r.status_code == 401
    # 6th attempt -> 429
    r2 = requests.post(f"{API}/auth/login", json={"employee_id": emp, "password": "x"})
    assert r2.status_code == 429, f"Expected 429 lockout, got {r2.status_code}: {r2.text}"
    assert "locked" in r2.json().get("detail", "").lower()


def test_successful_login_resets_attempts():
    # Cause 2 failed attempts on EMP002, then login successfully, then 2 more fails
    for _ in range(2):
        r = requests.post(f"{API}/auth/login", json={"employee_id": "EMP002", "password": "wrong"})
        assert r.status_code == 401
    ok = requests.post(f"{API}/auth/login", json={"employee_id": "EMP002", "password": "Volvo@123"})
    assert ok.status_code == 200
    # Should NOT be locked after success-reset + 2 more failures (total 2)
    for _ in range(2):
        r = requests.post(f"{API}/auth/login", json={"employee_id": "EMP002", "password": "wrong"})
        assert r.status_code == 401
