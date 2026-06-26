"""
VOLVO Tool Crib - Backend API tests
Covers: auth, items, GRN, issue, master data, dashboard, transactions
"""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://mystifying-dewdney-10.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


# --- Fixtures ----------------------------------------------------------------
@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def admin_token(session):
    r = session.post(f"{API}/auth/login", json={"employee_id": "ADMIN001", "password": "Admin@123"})
    assert r.status_code == 200, f"Login failed: {r.status_code} {r.text}"
    data = r.json()
    assert "access_token" in data and "user" in data
    assert data["user"]["employee_id"] == "ADMIN001"
    return data["access_token"]


@pytest.fixture(scope="session")
def auth(admin_token):
    return {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}


# --- Health & Auth -----------------------------------------------------------
def test_health(session):
    r = session.get(f"{API}/")
    assert r.status_code == 200
    assert r.json().get("status") == "ok"


def test_unauthenticated_blocks_protected(session):
    s = requests.Session()  # no cookies
    r = s.get(f"{API}/items")
    assert r.status_code == 401


def test_login_invalid(session):
    r = session.post(f"{API}/auth/login", json={"employee_id": "ADMIN001", "password": "wrong"})
    assert r.status_code == 401


def test_login_seeded_emp(session):
    r = session.post(f"{API}/auth/login", json={"employee_id": "EMP001", "password": "Volvo@123"})
    assert r.status_code == 200


def test_me(auth):
    r = requests.get(f"{API}/auth/me", headers=auth)
    assert r.status_code == 200
    data = r.json()
    assert data["employee_id"] == "ADMIN001"
    assert "password_hash" not in data


def test_logout_endpoint(auth):
    r = requests.post(f"{API}/auth/logout", headers=auth)
    assert r.status_code == 200


# --- Master data -------------------------------------------------------------
@pytest.mark.parametrize("endpoint", [
    "suppliers", "lines", "stations", "brands", "tool-types", "categories", "auth/users", "company"
])
def test_master_lists(auth, endpoint):
    r = requests.get(f"{API}/{endpoint}", headers=auth)
    assert r.status_code == 200, f"{endpoint} -> {r.status_code}"
    data = r.json()
    if endpoint != "company":
        assert isinstance(data, list)
        assert len(data) > 0, f"{endpoint} empty"


def test_create_and_delete_supplier(auth):
    payload = {"name": "TEST_Supplier_X", "contact_person": "Tester", "mobile": "9999999999", "email": "t@t.com"}
    r = requests.post(f"{API}/suppliers", headers=auth, json=payload)
    assert r.status_code == 200
    sid = r.json()["id"]
    # verify in list
    lst = requests.get(f"{API}/suppliers", headers=auth).json()
    assert any(s["id"] == sid for s in lst)
    # delete
    d = requests.delete(f"{API}/suppliers/{sid}", headers=auth)
    assert d.status_code == 200
    assert d.json().get("deleted") == 1


def test_create_user_admin(auth):
    emp_id = f"TST{int(time.time()) % 100000}"
    r = requests.post(f"{API}/auth/users", headers=auth, json={
        "employee_id": emp_id, "name": "TEST User", "password": "Test@123", "role": "Viewer"
    })
    assert r.status_code == 200
    assert r.json()["employee_id"] == emp_id.upper()


# --- Items -------------------------------------------------------------------
def test_items_list_with_status(auth):
    r = requests.get(f"{API}/items", headers=auth)
    assert r.status_code == 200
    items = r.json()
    assert len(items) >= 12
    for it in items:
        assert it["stock_status"] in ("Healthy", "Low", "Critical", "Out")


@pytest.fixture(scope="session")
def created_item_id(auth):
    payload = {
        "main_category": "Consumables", "sub_category": "Drill Bits",
        "item_name": "TEST_DrillBit", "unit": "Nos",
        "min_stock": 5, "max_stock": 50, "current_stock": 3, "lead_time_days": 7,
    }
    r = requests.post(f"{API}/items", headers=auth, json=payload)
    assert r.status_code == 200
    data = r.json()
    assert data["stock_status"] == "Critical"  # 3 < 5
    return data["id"]


def test_item_details(auth, created_item_id):
    r = requests.get(f"{API}/items/{created_item_id}/details", headers=auth)
    assert r.status_code == 200
    body = r.json()
    assert "item" in body and "purchases" in body and "suppliers" in body and "issues" in body


# --- GRN ---------------------------------------------------------------------
def test_grn_creates_and_increases_stock(auth, created_item_id):
    suppliers = requests.get(f"{API}/suppliers", headers=auth).json()
    sid = suppliers[0]["id"]
    inv = f"TESTINV-{int(time.time())}"
    po = f"TESTPO-{int(time.time())}"
    before = next(it for it in requests.get(f"{API}/items", headers=auth).json() if it["id"] == created_item_id)
    payload = {
        "supplier_id": sid, "invoice_number": inv, "po_number": po,
        "lines": [{"item_id": created_item_id, "quantity": 10, "unit_price": 100.0}]
    }
    r = requests.post(f"{API}/grn", headers=auth, json=payload)
    assert r.status_code == 200, r.text
    grn = r.json()
    assert grn["total_value"] == 1000.0
    # stock check
    after = next(it for it in requests.get(f"{API}/items", headers=auth).json() if it["id"] == created_item_id)
    assert after["current_stock"] == before["current_stock"] + 10
    # duplicate
    r2 = requests.post(f"{API}/grn", headers=auth, json=payload)
    assert r2.status_code == 400


def test_issue_decreases_stock(auth, created_item_id):
    before = next(it for it in requests.get(f"{API}/items", headers=auth).json() if it["id"] == created_item_id)
    payload = {
        "item_id": created_item_id, "employee_id": "EMP001",
        "line": "EXC", "station": "EXC-ST01", "quantity": 2,
    }
    r = requests.post(f"{API}/issue", headers=auth, json=payload)
    assert r.status_code == 200
    after = next(it for it in requests.get(f"{API}/items", headers=auth).json() if it["id"] == created_item_id)
    assert after["current_stock"] == before["current_stock"] - 2


def test_issue_insufficient_stock(auth, created_item_id):
    payload = {
        "item_id": created_item_id, "employee_id": "EMP001",
        "line": "EXC", "quantity": 99999,
    }
    r = requests.post(f"{API}/issue", headers=auth, json=payload)
    assert r.status_code == 400


# --- Dashboard ---------------------------------------------------------------
def test_dashboard(auth):
    r = requests.get(f"{API}/dashboard", headers=auth)
    assert r.status_code == 200
    d = r.json()
    for k in ("kpis", "by_category_value", "purchase_by_category", "purchase_by_month",
              "purchase_by_supplier", "consumption_by_line", "top_items"):
        assert k in d
    kpis = d["kpis"]
    for k in ("total_inventory_value", "total_purchase", "total_items", "low_stock",
              "critical_stock", "out_of_stock", "total_grns", "total_issues"):
        assert k in kpis
    assert kpis["total_items"] >= 12
    assert len(d["purchase_by_month"]) > 0


# --- Transactions ------------------------------------------------------------
def test_grns_and_issues_lists(auth):
    g = requests.get(f"{API}/grn", headers=auth)
    assert g.status_code == 200 and isinstance(g.json(), list)
    i = requests.get(f"{API}/issues", headers=auth)
    assert i.status_code == 200 and isinstance(i.json(), list)
    p = requests.get(f"{API}/purchases", headers=auth)
    assert p.status_code == 200 and isinstance(p.json(), list)


# --- Cleanup -----------------------------------------------------------------
def test_zz_cleanup_item(auth, created_item_id):
    r = requests.delete(f"{API}/items/{created_item_id}", headers=auth)
    assert r.status_code == 200
