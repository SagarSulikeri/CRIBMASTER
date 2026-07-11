"""
VOLVO Tool Crib v2.0 (Phase 3) - PRD-aligned backend tests
Covers:
- Asset catalog + 4-main-category validation
- Assets list/create/duplicate/scrap + scrap-register
- Tools list/create + Issue (Spare->In Service w/ next due) + Recalibrate (Pass/Fail)
- Tool status transitions (Spare/Scrapped)
- Tool calibrations log
- Tool summary aggregation
- Audit auto-populate + entry update + action item auto-create
- Production unique (year,month,line) + update
- Labour & Improvement costs + dashboard 9 KPIs + production cards
- Notifications (stock + cal + action)
- 8 Reports xlsx + pdf
- Rate-limit lockout
"""
import io
import os
import time
import pytest
import requests
from openpyxl import load_workbook

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://mystifying-dewdney-10.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


# ---------------- Fixtures ----------------
@pytest.fixture(scope="session")
def admin_auth():
    r = requests.post(f"{API}/auth/login", json={"employee_id": "ADMIN001", "password": "Admin@123"})
    assert r.status_code == 200, f"admin login failed: {r.text}"
    tok = r.json()["access_token"]
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def super_auth():
    r = requests.post(f"{API}/auth/login", json={"employee_id": "SUPER001", "password": "Super@123"})
    assert r.status_code == 200, f"super login failed: {r.text}"
    tok = r.json()["access_token"]
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# ---------------- Auth & rate limit ----------------
def test_admin_login_and_me(admin_auth):
    r = requests.get(f"{API}/auth/me", headers=admin_auth)
    assert r.status_code == 200
    assert r.json()["employee_id"] == "ADMIN001"
    assert r.json()["role"] == "Administrator"


def test_super_login(super_auth):
    r = requests.get(f"{API}/auth/me", headers=super_auth)
    assert r.status_code == 200
    assert r.json()["role"] == "SuperAdmin"


def test_rate_limit_lockout():
    """5 wrong attempts on a fresh ID should yield 429"""
    rl_emp = f"RL{int(time.time()) % 10000}"
    last = None
    for _ in range(5):
        last = requests.post(f"{API}/auth/login", json={"employee_id": rl_emp, "password": "bad"})
        assert last.status_code in (401, 429)
    # 6th must be 429
    final = requests.post(f"{API}/auth/login", json={"employee_id": rl_emp, "password": "bad"})
    assert final.status_code == 429, f"Expected 429 lockout, got {final.status_code} {final.text}"


# ---------------- Asset categories ----------------
def test_asset_categories_catalog(admin_auth):
    r = requests.get(f"{API}/asset-categories", headers=admin_auth)
    assert r.status_code == 200
    cats = r.json()
    mains = {c["main"] for c in cats}
    assert {"Fixtures & Templates", "Slings", "Lifting Tackles", "Special Tools"}.issubset(mains)
    slings = next(c for c in cats if c["main"] == "Slings")
    assert {"Chain Sling", "Belt Sling", "Wire Rope Sling"}.issubset(set(slings["subs"]))


# ---------------- Assets ----------------
def test_assets_seeded_with_qr(admin_auth):
    r = requests.get(f"{API}/assets", headers=admin_auth)
    assert r.status_code == 200
    assets = r.json()
    assert len(assets) >= 14, f"Expected >=14 seeded assets, got {len(assets)}"
    aids = [a["asset_id"] for a in assets]
    assert len(aids) == len(set(aids)), "asset_id should be unique"
    for a in assets:
        assert a.get("qr_code", "").startswith("data:image/png;base64,"), f"missing/invalid qr for {a['asset_id']}"
        assert a["main_category"] in {"Fixtures & Templates", "Slings", "Lifting Tackles", "Special Tools"}


def test_create_asset_invalid_main_sub_pair(admin_auth):
    bad = {"asset_id": f"TEST-BAD-{int(time.time())}", "main_category": "Slings",
           "sub_category": "Fixture", "description": "wrong pair"}
    r = requests.post(f"{API}/assets", headers=admin_auth, json=bad)
    assert r.status_code == 400


def test_create_asset_invalid_main(admin_auth):
    bad = {"asset_id": f"TEST-BAD2-{int(time.time())}", "main_category": "Random",
           "sub_category": "Fixture", "description": "bad main"}
    r = requests.post(f"{API}/assets", headers=admin_auth, json=bad)
    assert r.status_code == 400


@pytest.fixture(scope="module")
def test_asset_id(admin_auth):
    payload = {"asset_id": f"TEST-AST-{int(time.time())}", "main_category": "Slings",
               "sub_category": "Belt Sling", "description": "TEST sling",
               "line": "EXC", "station": "EXC-ST01", "quantity": 1, "spare_quantity": 0}
    r = requests.post(f"{API}/assets", headers=admin_auth, json=payload)
    assert r.status_code == 200, r.text
    a = r.json()
    assert a["status"] == "In Service"
    assert a.get("qr_code", "").startswith("data:image/png;base64,")
    return a["id"], a["asset_id"]


def test_duplicate_asset_id(admin_auth, test_asset_id):
    _, aid = test_asset_id
    dup = {"asset_id": aid, "main_category": "Slings", "sub_category": "Belt Sling", "description": "dup"}
    r = requests.post(f"{API}/assets", headers=admin_auth, json=dup)
    assert r.status_code == 400


def test_scrap_asset_flow(admin_auth, test_asset_id):
    asset_db_id, aid = test_asset_id
    r = requests.post(f"{API}/assets/{asset_db_id}/scrap", headers=admin_auth,
                      json={"scrap_reason": "Wear & Tear", "remarks": "TEST scrap"})
    assert r.status_code == 200
    # asset now Scrapped
    g = requests.get(f"{API}/assets/{asset_db_id}", headers=admin_auth)
    assert g.json()["status"] == "Scrapped"
    # scrapping again -> 400
    again = requests.post(f"{API}/assets/{asset_db_id}/scrap", headers=admin_auth,
                          json={"scrap_reason": "x"})
    assert again.status_code == 400
    # in scrap register
    sr = requests.get(f"{API}/scrap-register", headers=admin_auth)
    assert sr.status_code == 200
    assert any(s.get("asset_id") == aid for s in sr.json())


# ---------------- Tools ----------------
def test_tools_seeded_with_cal_status(admin_auth):
    r = requests.get(f"{API}/tools", headers=admin_auth)
    assert r.status_code == 200
    tools = r.json()
    assert len(tools) >= 10
    valid_statuses = {"Valid", "Due Soon", "Overdue", "N/A"}
    for t in tools:
        assert t["calibration_due_status"] in valid_statuses


@pytest.fixture(scope="module")
def new_tool(admin_auth):
    payload = {"tool_id": f"TEST-TQ-{int(time.time())}", "tool_type": "Torque Wrench",
               "head_size": "1/2 inch", "torque_value": "10-100", "tool_range": "10-100",
               "brand": "Norbar"}
    r = requests.post(f"{API}/tools", headers=admin_auth, json=payload)
    assert r.status_code == 200, r.text
    t = r.json()
    assert t["status"] == "Spare"
    assert t["calibration_due_status"] == "N/A"
    return t


def test_new_tool_invalid_tool_type(admin_auth):
    payload = {"tool_id": f"TEST-INV-{int(time.time())}", "tool_type": "Hammer"}
    r = requests.post(f"{API}/tools", headers=admin_auth, json=payload)
    assert r.status_code == 400


def test_issue_tool_sets_in_service_and_next_due(admin_auth, new_tool):
    r = requests.post(f"{API}/tools/{new_tool['id']}/issue", headers=admin_auth,
                      json={"line": "EXC", "station": "EXC-ST01",
                            "calibrated_on": "2026-01-01", "calibration_frequency_days": 365,
                            "calibration_vendor": "Precision Calibration Services",
                            "issued_to": "EMP001"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["next_calibration_due"] == "2027-01-01"
    # tool now In Service
    g = requests.get(f"{API}/tools/{new_tool['id']}", headers=admin_auth).json()
    assert g["tool"]["status"] == "In Service"
    assert g["tool"]["line"] == "EXC"
    # issuing again -> 400 (not Spare anymore)
    again = requests.post(f"{API}/tools/{new_tool['id']}/issue", headers=admin_auth,
                          json={"line": "EXC", "station": "EXC-ST01",
                                "calibrated_on": "2026-01-01"})
    assert again.status_code == 400
    # calibration history has 1 entry from issue
    cals = requests.get(f"{API}/tool-calibrations", headers=admin_auth).json()
    assert any(c["tool_id"] == new_tool["id"] and c.get("event") == "Issue" for c in cals)


def test_recalibrate_fail_sets_damaged(admin_auth, new_tool):
    r = requests.post(f"{API}/tools/{new_tool['id']}/recalibrate", headers=admin_auth,
                      json={"calibrated_on": "2026-01-10", "calibration_frequency_days": 365,
                            "calibration_vendor": "x", "cost": 500, "result": "Fail",
                            "certificate_no": "CERT-F-1", "remarks": "TEST fail"})
    assert r.status_code == 200
    assert r.json()["status"] == "Damaged"
    g = requests.get(f"{API}/tools/{new_tool['id']}", headers=admin_auth).json()
    assert g["tool"]["status"] == "Damaged"


def test_status_back_to_spare_clears_assignment(admin_auth, new_tool):
    # set back to Spare
    r = requests.put(f"{API}/tools/{new_tool['id']}/status", headers=admin_auth,
                     json={"status": "Spare"})
    assert r.status_code == 200
    g = requests.get(f"{API}/tools/{new_tool['id']}", headers=admin_auth).json()
    assert g["tool"]["status"] == "Spare"
    assert g["tool"]["line"] in ("", None)


def test_status_invalid_value(admin_auth, new_tool):
    r = requests.put(f"{API}/tools/{new_tool['id']}/status", headers=admin_auth,
                     json={"status": "Broken"})
    assert r.status_code == 400


def test_scrap_tool_via_status_adds_to_scrap_register(admin_auth, new_tool):
    r = requests.put(f"{API}/tools/{new_tool['id']}/status", headers=admin_auth,
                     json={"status": "Scrapped", "scrap_reason": "EOL", "remarks": "TEST tool scrap"})
    assert r.status_code == 200
    sr = requests.get(f"{API}/scrap-register", headers=admin_auth).json()
    assert any(s.get("ref_type") == "tool" and s.get("ref_id") == new_tool["id"] for s in sr)


def test_tool_summary_aggregation(admin_auth):
    r = requests.get(f"{API}/tool-summary", headers=admin_auth, params={"line": "EXC", "station": "EXC-ST01"})
    assert r.status_code == 200
    body = r.json()
    assert "summary" in body and "station_tools" in body
    assert isinstance(body["summary"], list)
    assert isinstance(body["station_tools"], list)
    for row in body["summary"]:
        for k in ("tool_type", "total", "spare", "in_service", "under_calibration", "damaged"):
            assert k in row


# ---------------- Audits ----------------
@pytest.fixture(scope="module")
def audit_id(admin_auth):
    payload = {"year": 2026, "line": "EXC", "station": "EXC-ST01",
               "auditor_emp": "EMP005", "audit_date": "2026-01-10", "notes": "TEST audit"}
    r = requests.post(f"{API}/audits", headers=admin_auth, json=payload)
    assert r.status_code == 200, r.text
    a = r.json()
    assert a["status"] == "In Progress"
    # entries auto-populated from In-Service assets at EXC/EXC-ST01
    # (seeded FIX-001 + SLG-CHN-002 + ST-001 = 3)
    assert isinstance(a["entries"], list)
    assert len(a["entries"]) >= 1, "Expected auto-populated entries from In Service assets"
    for e in a["entries"]:
        assert "months" in e and len(e["months"]) == 12
        assert all(str(m) in e["months"] for m in range(1, 13))
    return a["id"], a["entries"][0]["asset_id"]


def test_audit_empty_entries_when_no_match(admin_auth):
    r = requests.post(f"{API}/audits", headers=admin_auth,
                      json={"year": 2026, "line": "ZZZ", "station": "ZZZ-ST99",
                            "auditor_emp": "EMP005", "audit_date": "2026-01-10"})
    assert r.status_code == 200
    assert r.json()["entries"] == []


def test_audit_entry_month_update(admin_auth, audit_id):
    aid, asset_code = audit_id
    r = requests.put(f"{API}/audits/{aid}/entry", headers=admin_auth,
                     json={"asset_id": asset_code, "month": 3, "completed": True,
                           "remarks": "checked"})
    assert r.status_code == 200
    full = requests.get(f"{API}/audits/{aid}", headers=admin_auth).json()
    e = next(x for x in full["entries"] if x["asset_id"] == asset_code)
    assert e["months"]["3"]["completed"] is True


def test_audit_follow_up_creates_action_item(admin_auth, audit_id):
    aid, asset_code = audit_id
    r = requests.put(f"{API}/audits/{aid}/entry", headers=admin_auth,
                     json={"asset_id": asset_code, "follow_up": "Re-calibrate",
                           "follow_up_remarks": "Visible wear"})
    assert r.status_code == 200
    items = requests.get(f"{API}/action-items", headers=admin_auth).json()
    matched = [i for i in items if i["audit_id"] == aid and i["asset_id"] == asset_code]
    assert len(matched) == 1, f"expected idempotent action item, got {len(matched)}"
    assert matched[0]["follow_up"] == "Re-calibrate"
    assert matched[0]["status"] == "Open"
    # idempotent upsert: calling again with different remarks should still be 1
    r2 = requests.put(f"{API}/audits/{aid}/entry", headers=admin_auth,
                      json={"asset_id": asset_code, "follow_up": "Re-calibrate",
                            "follow_up_remarks": "Updated"})
    assert r2.status_code == 200
    items2 = requests.get(f"{API}/action-items", headers=admin_auth).json()
    matched2 = [i for i in items2 if i["audit_id"] == aid and i["asset_id"] == asset_code]
    assert len(matched2) == 1


# ---------------- Production ----------------
def test_production_unique_year_month_line(admin_auth):
    payload = {"year": 2099, "month": 1, "line": "EXC", "machines_produced": 10}
    r1 = requests.post(f"{API}/production", headers=admin_auth, json=payload)
    assert r1.status_code in (200, 400)  # could already exist
    # ensure now creates
    if r1.status_code == 400:
        # already exists, just try duplicate path
        r2 = requests.post(f"{API}/production", headers=admin_auth, json=payload)
        assert r2.status_code == 400
        return
    pid = r1.json()["id"]
    r2 = requests.post(f"{API}/production", headers=admin_auth, json=payload)
    assert r2.status_code == 400
    # update
    upd = requests.put(f"{API}/production/{pid}", headers=admin_auth,
                       json={"machines_produced": 22})
    assert upd.status_code == 200
    prod = requests.get(f"{API}/production", headers=admin_auth, params={"year": 2099}).json()
    target = next(p for p in prod if p["id"] == pid)
    assert target["machines_produced"] == 22
    # cleanup
    requests.delete(f"{API}/production/{pid}", headers=admin_auth)


def test_production_invalid_month(admin_auth):
    r = requests.post(f"{API}/production", headers=admin_auth,
                      json={"year": 2099, "month": 13, "line": "EXC", "machines_produced": 1})
    assert r.status_code == 400


# ---------------- Labour & Improvement ----------------
def test_labour_and_improvement_create(admin_auth):
    r1 = requests.post(f"{API}/labour-costs", headers=admin_auth,
                       json={"year": 2099, "month": 6, "line": "EXC",
                             "amount": 12345.67, "description": "TEST labour"})
    assert r1.status_code == 200
    r2 = requests.post(f"{API}/improvement-costs", headers=admin_auth,
                       json={"year": 2099, "month": 6, "line": "EXC",
                             "amount": 5000, "description": "TEST kaizen"})
    assert r2.status_code == 200
    # verify in lists
    lab = requests.get(f"{API}/labour-costs", headers=admin_auth).json()
    assert any(x["year"] == 2099 and x["amount"] == 12345.67 for x in lab)
    imp = requests.get(f"{API}/improvement-costs", headers=admin_auth).json()
    assert any(x["year"] == 2099 and x["amount"] == 5000 for x in imp)
    # cleanup
    for x in lab:
        if x["year"] == 2099:
            requests.delete(f"{API}/labour-costs/{x['id']}", headers=admin_auth)
    for x in imp:
        if x["year"] == 2099:
            requests.delete(f"{API}/improvement-costs/{x['id']}", headers=admin_auth)


# ---------------- Dashboard ----------------
def test_dashboard_all_9_cost_kpis_and_production_cards(admin_auth):
    r = requests.get(f"{API}/dashboard", headers=admin_auth)
    assert r.status_code == 200
    d = r.json()
    kpis = d["kpis"]
    # 9 PRD cost KPI fields
    for k in ("consumable_cost", "safety_cost", "small_tool_cost",
              "fixtures_templates_cost", "slings_lifting_cost",
              "calibration_cost", "labour_cost", "improvement_cost",
              "total_inventory_value"):
        assert k in kpis, f"missing KPI {k}"
        assert isinstance(kpis[k], (int, float))
    assert "production_cards" in d
    assert isinstance(d["production_cards"], list)
    assert len(d["production_cards"]) >= 4, "expected one card per Line (>=4)"
    for c in d["production_cards"]:
        for k in ("line_code", "machines_produced", "monthly_cost", "cost_per_machine"):
            assert k in c
        # cost_per_machine must equal monthly_cost/machines when machines>0
        if c["machines_produced"] > 0:
            assert c["cost_per_machine"] == round(c["monthly_cost"] / c["machines_produced"], 2)
        else:
            assert c["cost_per_machine"] == 0


# ---------------- Notifications ----------------
def test_notifications_includes_types(admin_auth):
    r = requests.get(f"{API}/notifications", headers=admin_auth)
    assert r.status_code == 200
    notifs = r.json()
    assert isinstance(notifs, list)
    types = {n["type"] for n in notifs}
    # stock items have Out/Critical/Low in seed, so stock should be present
    assert "stock" in types, f"expected stock alerts, got types {types}"
    for n in notifs:
        assert n["severity"] in ("high", "medium", "low")


# ---------------- Reports xlsx + pdf ----------------
REPORT_NAMES = ["inventory", "purchases", "issues", "assets",
                "calibration-due", "production", "scrap-register", "vendor-purchases"]


@pytest.mark.parametrize("name", REPORT_NAMES)
def test_report_xlsx(admin_auth, name):
    r = requests.get(f"{API}/reports/{name}/xlsx", headers=admin_auth)
    assert r.status_code == 200, f"{name} xlsx failed: {r.status_code}"
    assert "spreadsheetml" in r.headers.get("Content-Type", "")
    wb = load_workbook(io.BytesIO(r.content))
    ws = wb.active
    # at minimum header row exists
    assert ws.max_row >= 1


@pytest.mark.parametrize("name", REPORT_NAMES)
def test_report_pdf(admin_auth, name):
    r = requests.get(f"{API}/reports/{name}/pdf", headers=admin_auth)
    assert r.status_code == 200, f"{name} pdf failed: {r.status_code}"
    assert r.headers.get("Content-Type", "").startswith("application/pdf")
    assert r.content[:4] == b"%PDF"


def test_unknown_report(admin_auth):
    r = requests.get(f"{API}/reports/nonsense/xlsx", headers=admin_auth)
    assert r.status_code == 404
