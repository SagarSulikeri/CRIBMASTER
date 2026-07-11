"""
 Tool Crib, Asset Management & Cost Management System
Backend - FastAPI + MongoDB (multi-tenant)
Full PRD implementation: Inventory · Assets · Tools/Calibration · Production · Audits · Scrap · Reports · Costs
"""
from dotenv import load_dotenv
from pathlib import Path
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os, io, uuid, base64, logging
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any

import bcrypt
import jwt
import qrcode
from openpyxl import Workbook
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel

# ----------------------------------------------------------------------------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = 60 * 8
DEFAULT_TENANT_ID = "tenant-volvo"

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger("volvo")
app = FastAPI(title="VOLVO Tool Crib API")
api = APIRouter(prefix="/api")

# ----------------------------------------------------------------------------
def now_utc() -> str: return datetime.now(timezone.utc).isoformat()
def new_id() -> str: return str(uuid.uuid4())
def hash_password(p: str) -> str: return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()
def verify_password(p: str, h: str) -> bool:
    try: return bcrypt.checkpw(p.encode(), h.encode())
    except Exception: return False

def create_access_token(uid, emp, role, tid):
    return jwt.encode({"sub": uid, "employee_id": emp, "role": role, "tenant_id": tid,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_MINUTES), "type": "access"},
        JWT_SECRET, algorithm=JWT_ALGORITHM)

async def get_current_user(request: Request):
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "): token = auth[7:]
    if not token: raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access": raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
        if not user: raise HTTPException(status_code=401, detail="User not found")
        tid = request.headers.get("X-Tenant-Id")
        if tid and user.get("role") == "SuperAdmin": user["tenant_id"] = tid
        return user
    except jwt.ExpiredSignatureError: raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError: raise HTTPException(status_code=401, detail="Invalid token")

def require_roles(*roles: str):
    async def checker(user=Depends(get_current_user)):
        if not roles: return user
        if user.get("role") == "SuperAdmin": return user
        if user.get("role") in roles: return user
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return checker

def tenant_scope(user, extra=None):
    q = {"tenant_id": user.get("tenant_id", DEFAULT_TENANT_ID)}
    if extra: q.update(extra)
    return q

def stamp_tenant(user, doc):
    doc["tenant_id"] = user.get("tenant_id", DEFAULT_TENANT_ID); return doc

def stock_status(cur, mn):
    if cur <= 0: return "Out"
    if cur < mn: return "Critical"
    if cur < mn * 1.5: return "Low"
    return "Healthy"

def qr_png_base64(data):
    img = qrcode.make(data); buf = io.BytesIO(); img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

# ----------------------------------------------------------------------------
# Asset category catalog (per PRD)
# ----------------------------------------------------------------------------
ASSET_CATEGORIES = {
    "Fixtures & Templates": ["Fixture", "Template"],
    "Slings": ["Chain Sling", "Belt Sling", "Wire Rope Sling"],
    "Lifting Tackles": ["Eye Bolt", "D Shackle", "Bow Shackle"],
    "Special Tools": ["Special Tool"],
}
ASSET_STATUS = ["In Service", "Spare", "Damaged", "Scrapped"]
TOOL_TYPES = ["Torque Wrench", "Torque Gun", "Torque Wrench", "Electric Gun"]
TOOL_STATUS = ["Spare", "In Service", "Under Calibration", "Damaged", "Scrapped"]

# ----------------------------------------------------------------------------
# Models
# ----------------------------------------------------------------------------
class LoginPayload(BaseModel):
    employee_id: str; password: str
class UserCreate(BaseModel):
    employee_id: str; name: str; password: str
    department: Optional[str] = ""; designation: Optional[str] = ""
    role: str = "Viewer"; tenant_id: Optional[str] = None
class TenantCreate(BaseModel):
    name: str; code: str; description: Optional[str] = ""

class ItemCreate(BaseModel):
    main_category: str; sub_category: str; item_name: str
    description: Optional[str] = ""; unit: str = "Nos"
    min_stock: int = 0; max_stock: int = 0; current_stock: int = 0
    lead_time_days: int = 7; storage_location: Optional[str] = ""
    remarks: Optional[str] = ""; image_url: Optional[str] = ""
class ItemUpdate(BaseModel):
    main_category: Optional[str] = None; sub_category: Optional[str] = None
    item_name: Optional[str] = None; description: Optional[str] = None
    unit: Optional[str] = None; min_stock: Optional[int] = None; max_stock: Optional[int] = None
    lead_time_days: Optional[int] = None; storage_location: Optional[str] = None
    remarks: Optional[str] = None; image_url: Optional[str] = None

class GRNLine(BaseModel):
    item_id: str; quantity: int; unit_price: float
class GRNCreate(BaseModel):
    supplier_id: str; invoice_number: str; po_number: str
    remarks: Optional[str] = ""; lines: List[GRNLine]
class IssueCreate(BaseModel):
    item_id: str; employee_id: str; line: str; station: Optional[str] = ""
    quantity: int; approved_by: Optional[str] = ""; remarks: Optional[str] = ""

class SupplierCreate(BaseModel):
    name: str; contact_person: Optional[str] = ""; mobile: Optional[str] = ""
    email: Optional[str] = ""; address: Optional[str] = ""; gst: Optional[str] = ""
class GenericName(BaseModel):
    name: str; code: Optional[str] = ""; parent: Optional[str] = ""
class CompanySettingsUpdate(BaseModel):
    company_name: Optional[str] = None; currency: Optional[str] = None
    financial_year: Optional[str] = None; logo_url: Optional[str] = None
    theme: Optional[str] = None

class AssetCreate(BaseModel):
    asset_id: str  # manual unique
    main_category: str  # one of ASSET_CATEGORIES keys
    sub_category: str   # one of values
    description: str
    line: Optional[str] = ""; station: Optional[str] = ""
    supplier: Optional[str] = ""; supplier_contact: Optional[str] = ""; supplier_email: Optional[str] = ""
    quantity: int = 1; spare_quantity: int = 0
    image_url: Optional[str] = ""
    drawing_available: bool = False; drawing_url: Optional[str] = ""
    remarks: Optional[str] = ""

class AssetUpdate(BaseModel):
    main_category: Optional[str] = None; sub_category: Optional[str] = None
    description: Optional[str] = None
    line: Optional[str] = None; station: Optional[str] = None
    supplier: Optional[str] = None; supplier_contact: Optional[str] = None; supplier_email: Optional[str] = None
    quantity: Optional[int] = None; spare_quantity: Optional[int] = None
    image_url: Optional[str] = None
    drawing_available: Optional[bool] = None; drawing_url: Optional[str] = None
    remarks: Optional[str] = None

class AssetScrap(BaseModel):
    scrap_reason: str; remarks: Optional[str] = ""

class ToolCreate(BaseModel):
    tool_id: str  # manual unique
    tool_type: str  # one of TOOL_TYPES
    head_size: Optional[str] = ""; torque_value: Optional[str] = ""
    tool_range: Optional[str] = ""; brand: Optional[str] = ""
    remarks: Optional[str] = ""; image_url: Optional[str] = ""
    # Spare by default. Line/station/calibration filled when issued

class ToolIssue(BaseModel):
    line: str; station: Optional[str] = ""
    calibrated_on: str  # YYYY-MM-DD
    calibration_frequency_days: int = 365
    calibration_vendor: Optional[str] = ""
    certificate_url: Optional[str] = ""
    issued_to: Optional[str] = ""

class ToolRecalibrate(BaseModel):
    calibrated_on: str
    calibration_frequency_days: int = 365
    calibration_vendor: Optional[str] = ""
    certificate_url: Optional[str] = ""
    cost: float = 0.0
    result: str = "Pass"
    certificate_no: Optional[str] = ""
    remarks: Optional[str] = ""

class ToolStatus(BaseModel):
    status: str  # one of TOOL_STATUS
    scrap_reason: Optional[str] = ""
    remarks: Optional[str] = ""

class AuditCreate(BaseModel):
    year: int
    line: str; station: str
    auditor_emp: str; audit_date: str
    notes: Optional[str] = ""

class AuditEntry(BaseModel):
    asset_id: str
    month: int  # 1..12
    completed: bool = True
    follow_up: Optional[str] = ""  # empty if none
    remarks: Optional[str] = ""

class ProductionCreate(BaseModel):
    year: int; month: int; line: str
    machines_produced: int

class LabourCostCreate(BaseModel):
    year: int; month: int; line: str
    amount: float
    description: Optional[str] = ""

class ImprovementCostCreate(BaseModel):
    year: int; month: int; line: str
    amount: float
    description: Optional[str] = ""

class DocumentCreate(BaseModel):
    name: str; category: str
    description: Optional[str] = ""
    file_url: str; file_type: Optional[str] = ""
    tags: List[str] = []; related_to: Optional[str] = ""

# Track failed login attempts
_failed: Dict[str, Dict[str, Any]] = {}
LOCKOUT_THRESHOLD = 5; LOCKOUT_MINUTES = 15

# ----------------------------------------------------------------------------
# Auth
# ----------------------------------------------------------------------------
@api.post("/auth/login")
async def login(payload: LoginPayload, response: Response):
    emp = payload.employee_id.strip().upper()
    info = _failed.get(emp)
    if info and info["count"] >= LOCKOUT_THRESHOLD:
        elapsed = (datetime.now(timezone.utc) - info["last"]).total_seconds()
        if elapsed < LOCKOUT_MINUTES * 60:
            r = int(LOCKOUT_MINUTES - elapsed / 60)
            raise HTTPException(status_code=429, detail=f"Account locked. Try again in {r} min.")
        _failed.pop(emp, None)
    user = await db.users.find_one({"employee_id": emp}, {"_id": 0})
    if not user or not verify_password(payload.password, user["password_hash"]):
        _failed[emp] = {"count": (info["count"] + 1) if info else 1, "last": datetime.now(timezone.utc)}
        raise HTTPException(status_code=401, detail="Invalid Employee ID or Password")
    _failed.pop(emp, None)
    token = create_access_token(user["id"], user["employee_id"], user["role"], user.get("tenant_id", DEFAULT_TENANT_ID))
    response.set_cookie("access_token", token, httponly=True, secure=False, samesite="lax",
        max_age=ACCESS_TOKEN_MINUTES * 60, path="/")
    user.pop("password_hash", None)
    return {"user": user, "access_token": token}

@api.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/"); return {"ok": True}

@api.get("/auth/me")
async def me(user=Depends(get_current_user)): return user

@api.post("/auth/users")
async def create_user(payload: UserCreate, admin=Depends(require_roles("Administrator"))):
    emp = payload.employee_id.strip().upper()
    if await db.users.find_one({"employee_id": emp}):
        raise HTTPException(status_code=400, detail="Employee ID already exists")
    tid = payload.tenant_id or admin.get("tenant_id", DEFAULT_TENANT_ID)
    u = {"id": new_id(), "employee_id": emp, "name": payload.name,
         "department": payload.department, "designation": payload.designation,
         "role": payload.role, "tenant_id": tid,
         "password_hash": hash_password(payload.password), "created_at": now_utc()}
    await db.users.insert_one(u); u.pop("password_hash", None); u.pop("_id", None); return u

@api.get("/auth/users")
async def list_users(user=Depends(get_current_user)):
    q = {} if user.get("role") == "SuperAdmin" else {"tenant_id": user.get("tenant_id")}
    return await db.users.find(q, {"_id": 0, "password_hash": 0}).to_list(2000)

# ----------------------------------------------------------------------------
# Tenants
# ----------------------------------------------------------------------------
@api.get("/tenants")
async def list_tenants(user=Depends(get_current_user)):
    if user.get("role") == "SuperAdmin":
        return await db.tenants.find({}, {"_id": 0}).to_list(500)
    t = await db.tenants.find_one({"id": user.get("tenant_id")}, {"_id": 0})
    return [t] if t else []

@api.post("/tenants")
async def create_tenant(payload: TenantCreate, _=Depends(require_roles("SuperAdmin"))):
    tid = f"tenant-{payload.code.lower()}"
    if await db.tenants.find_one({"id": tid}):
        raise HTTPException(status_code=400, detail="Tenant code already exists")
    doc = {"id": tid, "name": payload.name, "code": payload.code.upper(),
           "description": payload.description, "created_at": now_utc()}
    await db.tenants.insert_one(doc.copy())
    await db.company_settings.insert_one({"id": new_id(), "tenant_id": tid,
        "company_name": payload.name, "currency": "INR", "financial_year": "April-March",
        "logo_url": "", "theme": "dark", "created_at": now_utc()})
    doc.pop("_id", None); return doc

@api.delete("/tenants/{tid}")
async def delete_tenant(tid: str, _=Depends(require_roles("SuperAdmin"))):
    if tid == DEFAULT_TENANT_ID:
        raise HTTPException(status_code=400, detail="Cannot delete default tenant")
    await db.tenants.delete_one({"id": tid}); return {"deleted": True}

# ----------------------------------------------------------------------------
# Master Data helpers
# ----------------------------------------------------------------------------
async def _list(coll, user): return await db[coll].find(tenant_scope(user), {"_id": 0}).to_list(2000)
async def _create(coll, doc, user):
    doc["id"] = new_id(); doc["created_at"] = now_utc(); stamp_tenant(user, doc)
    await db[coll].insert_one(doc); doc.pop("_id", None); return doc
async def _delete(coll, _id, user):
    r = await db[coll].delete_one(tenant_scope(user, {"id": _id})); return {"deleted": r.deleted_count}

# Suppliers
@api.get("/suppliers")
async def list_suppliers(user=Depends(get_current_user)): return await _list("suppliers", user)
@api.post("/suppliers")
async def create_supplier(p: SupplierCreate, user=Depends(get_current_user)): return await _create("suppliers", p.model_dump(), user)
@api.delete("/suppliers/{sid}")
async def delete_supplier(sid: str, user=Depends(get_current_user)): return await _delete("suppliers", sid, user)

# Lines
@api.get("/lines")
async def list_lines(user=Depends(get_current_user)): return await _list("lines", user)
@api.post("/lines")
async def create_line(p: GenericName, user=Depends(get_current_user)): return await _create("lines", p.model_dump(), user)
@api.delete("/lines/{lid}")
async def delete_line(lid: str, user=Depends(get_current_user)): return await _delete("lines", lid, user)

# Stations
@api.get("/stations")
async def list_stations(user=Depends(get_current_user)): return await _list("stations", user)
@api.post("/stations")
async def create_station(p: GenericName, user=Depends(get_current_user)): return await _create("stations", p.model_dump(), user)
@api.delete("/stations/{sid}")
async def delete_station(sid: str, user=Depends(get_current_user)): return await _delete("stations", sid, user)

# Brands
@api.get("/brands")
async def list_brands(user=Depends(get_current_user)): return await _list("brands", user)
@api.post("/brands")
async def create_brand(p: GenericName, user=Depends(get_current_user)): return await _create("brands", p.model_dump(), user)
@api.delete("/brands/{bid}")
async def delete_brand(bid: str, user=Depends(get_current_user)): return await _delete("brands", bid, user)

# Tool Types
@api.get("/tool-types")
async def list_tool_types(user=Depends(get_current_user)): return await _list("tool_types", user)
@api.post("/tool-types")
async def create_tool_type(p: GenericName, user=Depends(get_current_user)): return await _create("tool_types", p.model_dump(), user)
@api.delete("/tool-types/{tid}")
async def delete_tool_type(tid: str, user=Depends(get_current_user)): return await _delete("tool_types", tid, user)

# Categories (for inventory)
@api.get("/categories")
async def list_categories(user=Depends(get_current_user)): return await _list("categories", user)
@api.post("/categories")
async def create_category(p: GenericName, user=Depends(get_current_user)): return await _create("categories", p.model_dump(), user)
@api.delete("/categories/{cid}")
async def delete_category(cid: str, user=Depends(get_current_user)): return await _delete("categories", cid, user)

# Asset categories catalog (read-only system list — exposed for UI dropdowns)
@api.get("/asset-categories")
async def asset_categories(_=Depends(get_current_user)):
    return [{"main": k, "subs": v} for k, v in ASSET_CATEGORIES.items()]

@api.get("/tool-type-catalog")
async def tool_type_catalog(_=Depends(get_current_user)):
    return TOOL_TYPES

# Company
@api.get("/company")
async def get_company(user=Depends(get_current_user)):
    doc = await db.company_settings.find_one(tenant_scope(user), {"_id": 0})
    if not doc:
        doc = {"id": new_id(), "tenant_id": user.get("tenant_id"), "company_name": "VOLVO",
               "currency": "INR", "financial_year": "April-March", "logo_url": "", "theme": "dark"}
        await db.company_settings.insert_one(doc.copy()); doc.pop("_id", None)
    return doc

@api.put("/company")
async def update_company(p: CompanySettingsUpdate, user=Depends(get_current_user)):
    updates = {k: v for k, v in p.model_dump().items() if v is not None}
    if updates: await db.company_settings.update_one(tenant_scope(user), {"$set": updates}, upsert=True)
    return await get_company(user)

# ----------------------------------------------------------------------------
# Inventory
# ----------------------------------------------------------------------------
@api.get("/items")
async def list_items(user=Depends(get_current_user)):
    items = await db.items.find(tenant_scope(user), {"_id": 0}).to_list(5000)
    for it in items: it["stock_status"] = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
    return items

@api.post("/items")
async def create_item(p: ItemCreate, user=Depends(get_current_user)):
    doc = p.model_dump(); doc["id"] = new_id(); doc["created_at"] = now_utc()
    doc["last_purchase_price"] = 0.0; doc["last_purchase_date"] = None
    stamp_tenant(user, doc); await db.items.insert_one(doc.copy()); doc.pop("_id", None)
    doc["stock_status"] = stock_status(doc["current_stock"], doc["min_stock"]); return doc

@api.put("/items/{item_id}")
async def update_item(item_id: str, p: ItemUpdate, user=Depends(get_current_user)):
    upd = {k: v for k, v in p.model_dump().items() if v is not None}
    if not upd: raise HTTPException(status_code=400, detail="No fields to update")
    r = await db.items.update_one(tenant_scope(user, {"id": item_id}), {"$set": upd})
    if r.matched_count == 0: raise HTTPException(status_code=404, detail="Item not found")
    doc = await db.items.find_one(tenant_scope(user, {"id": item_id}), {"_id": 0})
    doc["stock_status"] = stock_status(doc.get("current_stock", 0), doc.get("min_stock", 0)); return doc

@api.delete("/items/{item_id}")
async def delete_item(item_id: str, user=Depends(get_current_user)):
    r = await db.items.delete_one(tenant_scope(user, {"id": item_id})); return {"deleted": r.deleted_count}

@api.get("/items/{item_id}/details")
async def item_details(item_id: str, user=Depends(get_current_user)):
    item = await db.items.find_one(tenant_scope(user, {"id": item_id}), {"_id": 0})
    if not item: raise HTTPException(status_code=404, detail="Item not found")
    item["stock_status"] = stock_status(item.get("current_stock", 0), item.get("min_stock", 0))
    purchases = await db.purchases.find(tenant_scope(user, {"item_id": item_id}), {"_id": 0}).sort("date", -1).to_list(500)
    suppliers = {s["id"]: s for s in await db.suppliers.find(tenant_scope(user), {"_id": 0}).to_list(2000)}
    sup_map: Dict[str, Dict[str, Any]] = {}
    for p in purchases:
        sid = p.get("supplier_id"); s = suppliers.get(sid, {})
        p["supplier_name"] = s.get("name", "Unknown")
        b = sup_map.setdefault(sid, {"supplier_id": sid, "supplier_name": s.get("name", "Unknown"),
            "contact_person": s.get("contact_person", ""), "mobile": s.get("mobile", ""),
            "email": s.get("email", ""), "last_price": 0, "last_purchase": None, "total_qty": 0})
        b["total_qty"] += p.get("quantity", 0)
        if b["last_purchase"] is None or p["date"] > b["last_purchase"]:
            b["last_purchase"] = p["date"]; b["last_price"] = p.get("unit_price", 0)
    issues = await db.issues.find(tenant_scope(user, {"item_id": item_id}), {"_id": 0}).sort("date", -1).to_list(500)
    return {"item": item, "purchases": purchases, "suppliers": list(sup_map.values()), "issues": issues}

# ----------------------------------------------------------------------------
# GRN & Issue
# ----------------------------------------------------------------------------
@api.post("/grn")
async def create_grn(p: GRNCreate, user=Depends(get_current_user)):
    if await db.grns.find_one(tenant_scope(user, {"invoice_number": p.invoice_number, "po_number": p.po_number})):
        raise HTTPException(status_code=400, detail="Duplicate Entry: Invoice + PO already exists")
    sup = await db.suppliers.find_one(tenant_scope(user, {"id": p.supplier_id}), {"_id": 0})
    if not sup: raise HTTPException(status_code=400, detail="Supplier not found")
    grn_no = f"GRN-{datetime.now(timezone.utc).strftime('%Y%m')}-{int(datetime.now(timezone.utc).timestamp()) % 100000:05d}"
    total = 0.0; line_rec = []
    for ln in p.lines:
        if ln.quantity <= 0: continue
        it = await db.items.find_one(tenant_scope(user, {"id": ln.item_id}), {"_id": 0})
        if not it: continue
        new_stock = it.get("current_stock", 0) + ln.quantity
        await db.items.update_one(tenant_scope(user, {"id": ln.item_id}), {"$set": {
            "current_stock": new_stock, "last_purchase_price": ln.unit_price, "last_purchase_date": now_utc()}})
        pd = {"id": new_id(), "item_id": ln.item_id, "item_name": it.get("item_name"),
              "supplier_id": p.supplier_id, "supplier_name": sup.get("name"),
              "quantity": ln.quantity, "unit_price": ln.unit_price, "total": ln.quantity * ln.unit_price,
              "po_number": p.po_number, "invoice_number": p.invoice_number, "grn_no": grn_no,
              "category": it.get("main_category"), "date": now_utc()}
        stamp_tenant(user, pd); await db.purchases.insert_one(pd.copy())
        total += ln.quantity * ln.unit_price
        line_rec.append({"item_id": ln.item_id, "item_name": it.get("item_name"),
                         "quantity": ln.quantity, "unit_price": ln.unit_price})
    grn = {"id": new_id(), "grn_no": grn_no, "supplier_id": p.supplier_id, "supplier_name": sup.get("name"),
           "invoice_number": p.invoice_number, "po_number": p.po_number, "remarks": p.remarks,
           "total_value": total, "lines": line_rec, "received_by": user.get("name"),
           "received_by_emp": user.get("employee_id"), "date": now_utc()}
    stamp_tenant(user, grn); await db.grns.insert_one(grn.copy()); grn.pop("_id", None); return grn

@api.get("/grn")
async def list_grns(user=Depends(get_current_user)):
    return await db.grns.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(1000)

@api.get("/purchases")
async def list_purchases(user=Depends(get_current_user)):
    return await db.purchases.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(2000)

@api.post("/issue")
async def issue_stock(p: IssueCreate, user=Depends(get_current_user)):
    it = await db.items.find_one(tenant_scope(user, {"id": p.item_id}), {"_id": 0})
    if not it: raise HTTPException(status_code=404, detail="Item not found")
    if p.quantity <= 0: raise HTTPException(status_code=400, detail="Quantity must be positive")
    if it.get("current_stock", 0) < p.quantity: raise HTTPException(status_code=400, detail="Insufficient stock")
    await db.items.update_one(tenant_scope(user, {"id": p.item_id}), {"$set": {"current_stock": it["current_stock"] - p.quantity}})
    iss = {"id": new_id(), "item_id": p.item_id, "item_name": it.get("item_name"),
           "category": it.get("main_category"), "employee_id": p.employee_id,
           "line": p.line, "station": p.station, "quantity": p.quantity,
           "unit_price": it.get("last_purchase_price", 0),
           "total_value": p.quantity * float(it.get("last_purchase_price", 0) or 0),
           "approved_by": p.approved_by, "remarks": p.remarks,
           "issued_by": user.get("name"), "issued_by_emp": user.get("employee_id"), "date": now_utc()}
    stamp_tenant(user, iss); await db.issues.insert_one(iss.copy()); iss.pop("_id", None); return iss

@api.get("/issues")
async def list_issues(user=Depends(get_current_user)):
    return await db.issues.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(2000)

# ----------------------------------------------------------------------------
# Asset Management (NEW STRUCTURE)
# ----------------------------------------------------------------------------
def validate_asset_category(main, sub):
    if main not in ASSET_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Invalid main category. Allowed: {list(ASSET_CATEGORIES.keys())}")
    if sub not in ASSET_CATEGORIES[main]:
        raise HTTPException(status_code=400, detail=f"Sub-category '{sub}' not valid for '{main}'. Allowed: {ASSET_CATEGORIES[main]}")

@api.get("/assets")
async def list_assets(user=Depends(get_current_user), include_scrapped: bool = False):
    q = tenant_scope(user)
    if not include_scrapped: q["status"] = {"$ne": "Scrapped"}
    return await db.assets.find(q, {"_id": 0}).sort("asset_id", 1).to_list(5000)

@api.post("/assets")
async def create_asset(p: AssetCreate, user=Depends(require_roles("Administrator", "Tool Manager"))):
    validate_asset_category(p.main_category, p.sub_category)
    aid = p.asset_id.strip().upper()
    if await db.assets.find_one(tenant_scope(user, {"asset_id": aid})):
        raise HTTPException(status_code=400, detail=f"Asset ID '{aid}' already exists")
    doc = p.model_dump(); doc["asset_id"] = aid
    doc["id"] = new_id(); doc["status"] = "In Service" if p.line else "Spare"
    doc["created_at"] = now_utc(); stamp_tenant(user, doc)
    doc["qr_code"] = qr_png_base64(f"VOLVO|{doc['tenant_id']}|ASSET|{aid}")
    await db.assets.insert_one(doc.copy()); doc.pop("_id", None); return doc

@api.put("/assets/{aid}")
async def update_asset(aid: str, p: AssetUpdate, user=Depends(require_roles("Administrator", "Tool Manager"))):
    upd = {k: v for k, v in p.model_dump().items() if v is not None}
    if not upd: raise HTTPException(status_code=400, detail="No fields to update")
    if "main_category" in upd or "sub_category" in upd:
        cur = await db.assets.find_one(tenant_scope(user, {"id": aid}), {"_id": 0})
        if cur: validate_asset_category(upd.get("main_category", cur["main_category"]), upd.get("sub_category", cur["sub_category"]))
    r = await db.assets.update_one(tenant_scope(user, {"id": aid}), {"$set": upd})
    if r.matched_count == 0: raise HTTPException(status_code=404, detail="Asset not found")
    return await db.assets.find_one(tenant_scope(user, {"id": aid}), {"_id": 0})

@api.delete("/assets/{aid}")
async def delete_asset(aid: str, user=Depends(require_roles("Administrator"))):
    r = await db.assets.delete_one(tenant_scope(user, {"id": aid})); return {"deleted": r.deleted_count}

@api.get("/assets/{aid}")
async def get_asset(aid: str, user=Depends(get_current_user)):
    a = await db.assets.find_one(tenant_scope(user, {"id": aid}), {"_id": 0})
    if not a: raise HTTPException(status_code=404, detail="Asset not found")
    return a

@api.post("/assets/{aid}/scrap")
async def scrap_asset(aid: str, p: AssetScrap, user=Depends(require_roles("Administrator", "Tool Manager"))):
    a = await db.assets.find_one(tenant_scope(user, {"id": aid}), {"_id": 0})
    if not a: raise HTTPException(status_code=404, detail="Asset not found")
    if a.get("status") == "Scrapped":
        raise HTTPException(status_code=400, detail="Asset already scrapped")
    await db.assets.update_one(tenant_scope(user, {"id": aid}), {"$set": {
        "status": "Scrapped", "scrap_reason": p.scrap_reason,
        "scrap_remarks": p.remarks, "scrapped_at": now_utc(),
        "scrapped_by": user.get("employee_id")}})
    # also add to scrap register collection for unified history
    scrap_doc = {"id": new_id(), "ref_type": "asset", "ref_id": aid,
                 "asset_id": a.get("asset_id"), "main_category": a.get("main_category"),
                 "sub_category": a.get("sub_category"), "description": a.get("description"),
                 "line": a.get("line"), "station": a.get("station"),
                 "scrap_reason": p.scrap_reason, "remarks": p.remarks,
                 "scrapped_at": now_utc(), "scrapped_by": user.get("employee_id"),
                 "scrapped_by_name": user.get("name")}
    stamp_tenant(user, scrap_doc); await db.scrap_register.insert_one(scrap_doc.copy())
    return {"ok": True}

@api.get("/scrap-register")
async def scrap_register(user=Depends(get_current_user)):
    return await db.scrap_register.find(tenant_scope(user), {"_id": 0}).sort("scrapped_at", -1).to_list(2000)

# ----------------------------------------------------------------------------
# Tools (Calibration)
# ----------------------------------------------------------------------------
def tool_calibration_status(t: Dict[str, Any]):
    if t.get("status") != "In Service":
        return {"calibration_due_status": "N/A", "days_remaining": None}
    nd = t.get("next_calibration_due")
    if not nd:
        return {"calibration_due_status": "N/A", "days_remaining": None}
    try:
        due = datetime.fromisoformat(nd + "T00:00:00+00:00")
    except Exception:
        return {"calibration_due_status": "N/A", "days_remaining": None}
    days = (due - datetime.now(timezone.utc)).days
    if days < 0: st = "Overdue"
    elif days < 30: st = "Due Soon"
    else: st = "Valid"
    return {"calibration_due_status": st, "days_remaining": days}

@api.get("/tools")
async def list_tools(user=Depends(get_current_user), include_scrapped: bool = False):
    q = tenant_scope(user)
    if not include_scrapped: q["status"] = {"$ne": "Scrapped"}
    tools = await db.tools.find(q, {"_id": 0}).sort("tool_id", 1).to_list(5000)
    for t in tools: t.update(tool_calibration_status(t))
    return tools

@api.post("/tools")
async def create_tool(p: ToolCreate, user=Depends(require_roles("Administrator", "Tool Manager"))):
    tid = p.tool_id.strip().upper()
    if await db.tools.find_one(tenant_scope(user, {"tool_id": tid})):
        raise HTTPException(status_code=400, detail=f"Tool ID '{tid}' already exists")
    if p.tool_type not in TOOL_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid tool_type. Allowed: {TOOL_TYPES}")
    doc = p.model_dump(); doc["tool_id"] = tid
    doc["id"] = new_id(); doc["unique_id"] = f"TC-{new_id()[:8].upper()}"
    doc["status"] = "Spare"  # all new tools start as spare
    doc["line"] = ""; doc["station"] = ""
    doc["calibrated_on"] = None; doc["next_calibration_due"] = None
    doc["calibration_frequency_days"] = 365; doc["calibration_vendor"] = ""
    doc["certificate_url"] = ""
    doc["created_at"] = now_utc(); stamp_tenant(user, doc)
    doc["qr_code"] = qr_png_base64(f"VOLVO|{doc['tenant_id']}|TOOL|{tid}")
    await db.tools.insert_one(doc.copy()); doc.pop("_id", None)
    doc.update(tool_calibration_status(doc)); return doc

@api.get("/tools/{tid}")
async def get_tool(tid: str, user=Depends(get_current_user)):
    t = await db.tools.find_one(tenant_scope(user, {"id": tid}), {"_id": 0})
    if not t: raise HTTPException(status_code=404, detail="Tool not found")
    t.update(tool_calibration_status(t))
    history = await db.tool_calibrations.find(tenant_scope(user, {"tool_id": tid}), {"_id": 0}).sort("calibrated_on", -1).to_list(200)
    return {"tool": t, "history": history}

@api.post("/tools/{tid}/issue")
async def issue_tool(tid: str, p: ToolIssue, user=Depends(require_roles("Administrator", "Tool Manager", "Store Keeper"))):
    """Issue a Spare tool to a line — requires calibration info per PRD."""
    t = await db.tools.find_one(tenant_scope(user, {"id": tid}), {"_id": 0})
    if not t: raise HTTPException(status_code=404, detail="Tool not found")
    if t.get("status") not in ("Spare",):
        raise HTTPException(status_code=400, detail=f"Tool must be in 'Spare' status. Current: {t.get('status')}")
    try:
        cal_dt = datetime.fromisoformat(p.calibrated_on + "T00:00:00+00:00")
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid calibrated_on date (use YYYY-MM-DD)")
    next_due = (cal_dt + timedelta(days=p.calibration_frequency_days)).isoformat()[:10]
    await db.tools.update_one(tenant_scope(user, {"id": tid}), {"$set": {
        "status": "In Service", "line": p.line, "station": p.station,
        "calibrated_on": p.calibrated_on, "next_calibration_due": next_due,
        "calibration_frequency_days": p.calibration_frequency_days,
        "calibration_vendor": p.calibration_vendor, "certificate_url": p.certificate_url,
        "issued_to": p.issued_to, "issued_at": now_utc(), "issued_by": user.get("employee_id")}})
    # log calibration history
    cal = {"id": new_id(), "tool_id": tid, "tool_code": t.get("tool_id"), "tool_type": t.get("tool_type"),
           "calibrated_on": p.calibrated_on, "next_due_date": next_due,
           "calibration_frequency_days": p.calibration_frequency_days,
           "calibration_vendor": p.calibration_vendor, "certificate_url": p.certificate_url,
           "result": "Pass", "cost": 0, "event": "Issue", "remarks": "",
           "logged_by": user.get("employee_id"), "logged_by_name": user.get("name"),
           "created_at": now_utc()}
    stamp_tenant(user, cal); await db.tool_calibrations.insert_one(cal.copy())
    return {"ok": True, "next_calibration_due": next_due}

@api.post("/tools/{tid}/recalibrate")
async def recalibrate_tool(tid: str, p: ToolRecalibrate, user=Depends(require_roles("Administrator", "Tool Manager"))):
    t = await db.tools.find_one(tenant_scope(user, {"id": tid}), {"_id": 0})
    if not t: raise HTTPException(status_code=404, detail="Tool not found")
    if t.get("status") not in ("In Service", "Under Calibration"):
        raise HTTPException(status_code=400, detail="Tool must be In Service or Under Calibration to record calibration")
    try:
        cal_dt = datetime.fromisoformat(p.calibrated_on + "T00:00:00+00:00")
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid calibrated_on date")
    next_due = (cal_dt + timedelta(days=p.calibration_frequency_days)).isoformat()[:10]
    new_status = "In Service" if p.result == "Pass" else "Damaged"
    await db.tools.update_one(tenant_scope(user, {"id": tid}), {"$set": {
        "status": new_status, "calibrated_on": p.calibrated_on, "next_calibration_due": next_due,
        "calibration_frequency_days": p.calibration_frequency_days,
        "calibration_vendor": p.calibration_vendor, "certificate_url": p.certificate_url}})
    cal = {"id": new_id(), "tool_id": tid, "tool_code": t.get("tool_id"), "tool_type": t.get("tool_type"),
           "calibrated_on": p.calibrated_on, "next_due_date": next_due,
           "calibration_frequency_days": p.calibration_frequency_days,
           "calibration_vendor": p.calibration_vendor, "certificate_url": p.certificate_url,
           "certificate_no": p.certificate_no, "cost": p.cost, "result": p.result,
           "event": "Recalibrate", "remarks": p.remarks,
           "logged_by": user.get("employee_id"), "logged_by_name": user.get("name"),
           "created_at": now_utc()}
    stamp_tenant(user, cal); await db.tool_calibrations.insert_one(cal.copy())
    return {"ok": True, "next_calibration_due": next_due, "status": new_status}

@api.put("/tools/{tid}/status")
async def update_tool_status(tid: str, p: ToolStatus, user=Depends(require_roles("Administrator", "Tool Manager"))):
    if p.status not in TOOL_STATUS:
        raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {TOOL_STATUS}")
    t = await db.tools.find_one(tenant_scope(user, {"id": tid}), {"_id": 0})
    if not t: raise HTTPException(status_code=404, detail="Tool not found")
    upd = {"status": p.status}
    if p.status == "Spare":  # returned to spare — clear assignment
        upd.update({"line": "", "station": "", "issued_to": ""})
    if p.status == "Scrapped":
        upd.update({"scrap_reason": p.scrap_reason, "scrap_remarks": p.remarks,
                    "scrapped_at": now_utc(), "scrapped_by": user.get("employee_id")})
        scrap_doc = {"id": new_id(), "ref_type": "tool", "ref_id": tid,
                     "asset_id": t.get("tool_id"), "main_category": "Tool",
                     "sub_category": t.get("tool_type"), "description": t.get("tool_id"),
                     "line": t.get("line"), "station": t.get("station"),
                     "scrap_reason": p.scrap_reason, "remarks": p.remarks,
                     "scrapped_at": now_utc(), "scrapped_by": user.get("employee_id"),
                     "scrapped_by_name": user.get("name")}
        stamp_tenant(user, scrap_doc); await db.scrap_register.insert_one(scrap_doc.copy())
    await db.tools.update_one(tenant_scope(user, {"id": tid}), {"$set": upd})
    return {"ok": True}

@api.get("/tool-calibrations")
async def all_calibrations(user=Depends(get_current_user)):
    return await db.tool_calibrations.find(tenant_scope(user), {"_id": 0}).sort("calibrated_on", -1).to_list(5000)

@api.get("/tool-summary")
async def tool_summary(user=Depends(get_current_user), line: Optional[str] = None, station: Optional[str] = None):
    q = tenant_scope(user, {"status": {"$ne": "Scrapped"}})
    tools = await db.tools.find(q, {"_id": 0}).to_list(5000)
    # filter
    if line and line != "All": tools = [t for t in tools if (t.get("line") == line or t.get("status") == "Spare")]
    if station and station != "All": tools = [t for t in tools if (t.get("station") == station or t.get("status") == "Spare")]
    # Aggregate
    agg: Dict[str, Dict[str, int]] = {}
    for t in tools:
        tt = t.get("tool_type", "Unknown")
        b = agg.setdefault(tt, {"tool_type": tt, "total": 0, "spare": 0, "in_service": 0,
                                "under_calibration": 0, "damaged": 0})
        b["total"] += 1
        if t.get("status") == "Spare": b["spare"] += 1
        elif t.get("status") == "In Service": b["in_service"] += 1
        elif t.get("status") == "Under Calibration": b["under_calibration"] += 1
        elif t.get("status") == "Damaged": b["damaged"] += 1
    # station tool list (only if station selected)
    station_tools = []
    if station and station != "All":
        for t in tools:
            if t.get("station") == station and t.get("status") != "Spare":
                t.update(tool_calibration_status(t))
                station_tools.append(t)
    return {"summary": list(agg.values()), "station_tools": station_tools}

# ----------------------------------------------------------------------------
# Audits (NEW - asset based, year/line/station, Jan-Dec grid)
# ----------------------------------------------------------------------------
@api.get("/audits")
async def list_audits(user=Depends(get_current_user)):
    return await db.audits.find(tenant_scope(user), {"_id": 0}).sort("audit_date", -1).to_list(500)

@api.post("/audits")
async def create_audit(p: AuditCreate, user=Depends(require_roles("Administrator", "Auditor", "Tool Manager"))):
    """Auto-populate eligible assets (In Service, in selected line+station)."""
    eligible = await db.assets.find(tenant_scope(user, {
        "status": "In Service", "line": p.line, "station": p.station
    }), {"_id": 0}).sort("asset_id", 1).to_list(2000)
    doc = p.model_dump()
    doc["id"] = new_id(); doc["status"] = "In Progress"; doc["created_at"] = now_utc()
    doc["entries"] = []
    # initialize entries grid: one row per asset, 12 months blank
    for a in eligible:
        doc["entries"].append({
            "asset_id": a.get("asset_id"), "asset_db_id": a.get("id"),
            "description": a.get("description"),
            "image_url": a.get("image_url", ""),
            "months": {str(m): {"completed": False, "remarks": ""} for m in range(1, 13)},
            "follow_up": "", "follow_up_remarks": "",
        })
    stamp_tenant(user, doc); await db.audits.insert_one(doc.copy()); doc.pop("_id", None); return doc

@api.put("/audits/{aid}/entry")
async def update_audit_entry(aid: str, payload: Dict[str, Any], user=Depends(require_roles("Administrator", "Auditor", "Tool Manager"))):
    """Update a single cell in audit grid. payload: {asset_id, month, completed?, follow_up?, follow_up_remarks?, remarks?}"""
    asset_id = payload.get("asset_id")
    if not asset_id: raise HTTPException(status_code=400, detail="asset_id required")
    a = await db.audits.find_one(tenant_scope(user, {"id": aid}), {"_id": 0})
    if not a: raise HTTPException(status_code=404, detail="Audit not found")
    entries = a.get("entries", [])
    updated = False
    for e in entries:
        if e.get("asset_id") == asset_id:
            if "month" in payload and payload["month"]:
                m = str(payload["month"])
                if m in e.get("months", {}):
                    if "completed" in payload: e["months"][m]["completed"] = bool(payload["completed"])
                    if "remarks" in payload: e["months"][m]["remarks"] = payload.get("remarks", "")
            if "follow_up" in payload: e["follow_up"] = payload.get("follow_up", "")
            if "follow_up_remarks" in payload: e["follow_up_remarks"] = payload.get("follow_up_remarks", "")
            updated = True; break
    if not updated: raise HTTPException(status_code=404, detail="Audit entry not found")
    # status auto-complete if any cell touched: keep In Progress until user closes
    await db.audits.update_one(tenant_scope(user, {"id": aid}), {"$set": {"entries": entries}})

    # auto-create action item for Tool Manager if follow-up set
    if payload.get("follow_up"):
        action = {"id": new_id(), "type": "follow-up", "audit_id": aid,
                  "asset_id": asset_id, "follow_up": payload["follow_up"],
                  "remarks": payload.get("follow_up_remarks", ""),
                  "line": a.get("line"), "station": a.get("station"),
                  "status": "Open", "created_at": now_utc(),
                  "created_by": user.get("employee_id")}
        stamp_tenant(user, action)
        # upsert by audit_id+asset_id
        await db.action_items.update_one(
            {"audit_id": aid, "asset_id": asset_id, "tenant_id": action["tenant_id"]},
            {"$set": action}, upsert=True
        )
    return {"ok": True}

@api.post("/audits/{aid}/close")
async def close_audit(aid: str, user=Depends(require_roles("Administrator", "Auditor", "Tool Manager"))):
    await db.audits.update_one(tenant_scope(user, {"id": aid}),
        {"$set": {"status": "Completed", "completed_at": now_utc()}})
    return {"ok": True}

@api.get("/audits/{aid}")
async def get_audit(aid: str, user=Depends(get_current_user)):
    a = await db.audits.find_one(tenant_scope(user, {"id": aid}), {"_id": 0})
    if not a: raise HTTPException(status_code=404, detail="Audit not found")
    return a

@api.get("/action-items")
async def list_action_items(user=Depends(get_current_user)):
    return await db.action_items.find(tenant_scope(user), {"_id": 0}).sort("created_at", -1).to_list(1000)

# ----------------------------------------------------------------------------
# Production Register
# ----------------------------------------------------------------------------
@api.get("/production")
async def list_production(user=Depends(get_current_user), year: Optional[int] = None):
    q = tenant_scope(user)
    if year: q["year"] = year
    return await db.production.find(q, {"_id": 0}).sort([("year", -1), ("line", 1), ("month", 1)]).to_list(2000)

@api.post("/production")
async def create_production(p: ProductionCreate, user=Depends(require_roles("Administrator", "Production Supervisor", "Tool Manager"))):
    if p.month < 1 or p.month > 12: raise HTTPException(status_code=400, detail="Month must be 1..12")
    key = tenant_scope(user, {"year": p.year, "month": p.month, "line": p.line.upper()})
    if await db.production.find_one(key):
        raise HTTPException(status_code=400, detail="Duplicate: production already recorded for year+month+line")
    doc = {"id": new_id(), "year": p.year, "month": p.month, "line": p.line.upper(),
           "machines_produced": p.machines_produced, "created_at": now_utc(),
           "created_by": user.get("employee_id")}
    stamp_tenant(user, doc); await db.production.insert_one(doc.copy()); doc.pop("_id", None); return doc

@api.put("/production/{pid}")
async def update_production(pid: str, payload: Dict[str, Any], user=Depends(require_roles("Administrator", "Production Supervisor", "Tool Manager"))):
    upd = {}
    if "machines_produced" in payload: upd["machines_produced"] = int(payload["machines_produced"])
    if not upd: raise HTTPException(status_code=400, detail="No fields to update")
    r = await db.production.update_one(tenant_scope(user, {"id": pid}), {"$set": upd})
    if r.matched_count == 0: raise HTTPException(status_code=404, detail="Not found")
    return {"ok": True}

@api.delete("/production/{pid}")
async def delete_production(pid: str, user=Depends(require_roles("Administrator"))):
    r = await db.production.delete_one(tenant_scope(user, {"id": pid})); return {"deleted": r.deleted_count}

# ----------------------------------------------------------------------------
# Labour & Improvement costs
# ----------------------------------------------------------------------------
@api.get("/labour-costs")
async def list_labour(user=Depends(get_current_user)):
    return await db.labour_costs.find(tenant_scope(user), {"_id": 0}).sort([("year", -1), ("month", -1)]).to_list(2000)

@api.post("/labour-costs")
async def create_labour(p: LabourCostCreate, user=Depends(require_roles("Administrator", "Tool Manager"))):
    doc = p.model_dump(); doc["line"] = doc["line"].upper(); doc["id"] = new_id()
    doc["created_at"] = now_utc(); doc["created_by"] = user.get("employee_id")
    stamp_tenant(user, doc); await db.labour_costs.insert_one(doc.copy()); doc.pop("_id", None); return doc

@api.delete("/labour-costs/{cid}")
async def delete_labour(cid: str, user=Depends(require_roles("Administrator"))):
    r = await db.labour_costs.delete_one(tenant_scope(user, {"id": cid})); return {"deleted": r.deleted_count}

@api.get("/improvement-costs")
async def list_improvement(user=Depends(get_current_user)):
    return await db.improvement_costs.find(tenant_scope(user), {"_id": 0}).sort([("year", -1), ("month", -1)]).to_list(2000)

@api.post("/improvement-costs")
async def create_improvement(p: ImprovementCostCreate, user=Depends(require_roles("Administrator", "Tool Manager"))):
    doc = p.model_dump(); doc["line"] = doc["line"].upper(); doc["id"] = new_id()
    doc["created_at"] = now_utc(); doc["created_by"] = user.get("employee_id")
    stamp_tenant(user, doc); await db.improvement_costs.insert_one(doc.copy()); doc.pop("_id", None); return doc

@api.delete("/improvement-costs/{cid}")
async def delete_improvement(cid: str, user=Depends(require_roles("Administrator"))):
    r = await db.improvement_costs.delete_one(tenant_scope(user, {"id": cid})); return {"deleted": r.deleted_count}

# ----------------------------------------------------------------------------
# Documents
# ----------------------------------------------------------------------------
@api.get("/documents")
async def list_documents(user=Depends(get_current_user)):
    return await db.documents.find(tenant_scope(user), {"_id": 0}).sort("created_at", -1).to_list(1000)

@api.post("/documents")
async def create_document(p: DocumentCreate, user=Depends(get_current_user)):
    doc = p.model_dump(); doc["id"] = new_id(); doc["created_at"] = now_utc(); doc["uploaded_by"] = user.get("name")
    stamp_tenant(user, doc); await db.documents.insert_one(doc.copy()); doc.pop("_id", None); return doc

@api.delete("/documents/{did}")
async def delete_document(did: str, user=Depends(get_current_user)):
    r = await db.documents.delete_one(tenant_scope(user, {"id": did})); return {"deleted": r.deleted_count}

# ----------------------------------------------------------------------------
# Notifications
# ----------------------------------------------------------------------------
async def compute_alerts(user):
    alerts = []
    items = await db.items.find(tenant_scope(user), {"_id": 0}).to_list(5000)
    for it in items:
        st = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
        if st == "Out":
            alerts.append({"id": f"stock-{it['id']}", "type": "stock", "severity": "high",
                "title": f"OUT: {it['item_name']}", "message": f"Minimum {it['min_stock']} {it.get('unit','')}", "link": "/inventory"})
        elif st == "Critical":
            alerts.append({"id": f"stock-{it['id']}", "type": "stock", "severity": "high",
                "title": f"Critical: {it['item_name']}", "message": f"{it['current_stock']} / min {it['min_stock']}", "link": "/inventory"})
        elif st == "Low":
            alerts.append({"id": f"stock-{it['id']}", "type": "stock", "severity": "medium",
                "title": f"Low: {it['item_name']}", "message": f"{it['current_stock']} / min {it['min_stock']}", "link": "/inventory"})

    tools = await db.tools.find(tenant_scope(user, {"status": "In Service"}), {"_id": 0}).to_list(5000)
    for t in tools:
        s = tool_calibration_status(t)
        if s["calibration_due_status"] == "Overdue":
            alerts.append({"id": f"cal-{t['id']}", "type": "calibration", "severity": "high",
                "title": f"Overdue: {t.get('tool_id')}", "message": f"{t.get('tool_type')} · Next due {t.get('next_calibration_due')}", "link": "/calibration"})
        elif s["calibration_due_status"] == "Due Soon":
            alerts.append({"id": f"cal-{t['id']}", "type": "calibration", "severity": "medium",
                "title": f"Due Soon: {t.get('tool_id')}", "message": f"{t.get('tool_type')} · {s['days_remaining']} days", "link": "/calibration"})

    # open action items
    actions = await db.action_items.find(tenant_scope(user, {"status": "Open"}), {"_id": 0}).to_list(500)
    for a in actions:
        alerts.append({"id": f"act-{a['id']}", "type": "action", "severity": "medium",
            "title": f"Audit follow-up: {a.get('follow_up')}",
            "message": f"Asset {a.get('asset_id')} · {a.get('line')}/{a.get('station')}", "link": "/audits"})
    return alerts

@api.get("/notifications")
async def list_notifications(user=Depends(get_current_user)):
    return await compute_alerts(user)

# ----------------------------------------------------------------------------
# Dashboard
# ----------------------------------------------------------------------------
@api.get("/dashboard")
async def dashboard(user=Depends(get_current_user)):
    scope = tenant_scope(user)
    items = await db.items.find(scope, {"_id": 0}).to_list(5000)
    purchases = await db.purchases.find(scope, {"_id": 0}).to_list(5000)
    issues = await db.issues.find(scope, {"_id": 0}).to_list(5000)
    assets = await db.assets.find(scope, {"_id": 0}).to_list(5000)
    tools = await db.tools.find(scope, {"_id": 0}).to_list(5000)
    tool_cals = await db.tool_calibrations.find(scope, {"_id": 0}).to_list(5000)
    audits = await db.audits.find(scope, {"_id": 0}).to_list(500)
    production = await db.production.find(scope, {"_id": 0}).to_list(2000)
    labour = await db.labour_costs.find(scope, {"_id": 0}).to_list(2000)
    improvements = await db.improvement_costs.find(scope, {"_id": 0}).to_list(2000)
    lines = await db.lines.find(scope, {"_id": 0}).to_list(50)

    # Inventory categories cost
    inv_value = 0; cost_consumables = 0; cost_safety = 0; cost_smalltools = 0
    by_cat_value = {}
    low = critical = out = 0
    for it in items:
        st = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
        val = it.get("current_stock", 0) * float(it.get("last_purchase_price", 0) or 0)
        inv_value += val
        cat = it.get("main_category", "Other")
        by_cat_value[cat] = by_cat_value.get(cat, 0) + val
        if cat == "Consumables": cost_consumables += val
        elif cat == "Safety": cost_safety += val
        elif cat == "Small Tools": cost_smalltools += val
        if st == "Low": low += 1
        elif st == "Critical": critical += 1
        elif st == "Out": out += 1

    # Asset value by main category
    fixtures_templates_cost = 0; slings_lifting_cost = 0
    # Asset doesn't have purchase_value any more in new schema, but keep using if present
    asset_by_main = {}
    for a in assets:
        if a.get("status") == "Scrapped": continue
        mc = a.get("main_category", "Other")
        val = a.get("purchase_value", 0) or 0
        asset_by_main[mc] = asset_by_main.get(mc, 0) + val
        if mc == "Fixtures & Templates": fixtures_templates_cost += val
        if mc in ("Slings", "Lifting Tackles"): slings_lifting_cost += val

    # Calibration cost (sum of tool_calibrations.cost)
    cal_cost = sum(c.get("cost", 0) or 0 for c in tool_cals)

    # Labour & Improvement
    labour_cost = sum(l.get("amount", 0) or 0 for l in labour)
    improvement_cost = sum(i.get("amount", 0) or 0 for i in improvements)

    # Purchase breakdown
    total_purchase = 0
    purchase_by_cat = {}; purchase_by_month = {}; purchase_by_supplier = {}
    for p in purchases:
        total_purchase += p.get("total", 0)
        cat = p.get("category", "Other")
        purchase_by_cat[cat] = purchase_by_cat.get(cat, 0) + p.get("total", 0)
        d = p.get("date", "")[:7]
        purchase_by_month[d] = purchase_by_month.get(d, 0) + p.get("total", 0)
        sn = p.get("supplier_name", "Unknown")
        purchase_by_supplier[sn] = purchase_by_supplier.get(sn, 0) + p.get("total", 0)

    # Issue consumption by line
    consumption_by_line = {}; consumption_by_item = {}
    consumption_by_month = {}
    for iss in issues:
        ln = iss.get("line", "Unknown")
        consumption_by_line[ln] = consumption_by_line.get(ln, 0) + iss.get("total_value", 0)
        iname = iss.get("item_name", "Unknown")
        b = consumption_by_item.setdefault(iname, {"item_name": iname, "qty": 0, "value": 0})
        b["qty"] += iss.get("quantity", 0); b["value"] += iss.get("total_value", 0)
        d = iss.get("date", "")[:7]
        consumption_by_month[d] = consumption_by_month.get(d, 0) + iss.get("total_value", 0)
    top_items = sorted(consumption_by_item.values(), key=lambda x: x["value"], reverse=True)[:10]

    # Calibration / Audit status counts
    cal_overdue = cal_due_soon = cal_valid = 0
    for t in tools:
        if t.get("status") == "In Service":
            s = tool_calibration_status(t)["calibration_due_status"]
            if s == "Overdue": cal_overdue += 1
            elif s == "Due Soon": cal_due_soon += 1
            else: cal_valid += 1

    audits_completed = len([a for a in audits if a.get("status") == "Completed"])
    audits_progress = len([a for a in audits if a.get("status") == "In Progress"])
    open_actions = await db.action_items.count_documents(tenant_scope(user, {"status": "Open"}))

    # Production cards: per line, current FY/Month
    cm = datetime.now(timezone.utc).strftime("%Y-%m")
    cy = datetime.now(timezone.utc).year; cmth = datetime.now(timezone.utc).month
    current_month_spend = purchase_by_month.get(cm, 0)

    # Cost-per-machine: per line monthly
    # production: {year, month, line, machines_produced}
    # expense per line per month: consumption (issues) + labour + improvement + cal cost share + assets... per PRD: Total expenses ÷ machines
    prod_index = {}
    for pr in production:
        k = (pr["year"], pr["month"], pr["line"].upper())
        prod_index[k] = prod_index.get(k, 0) + pr["machines_produced"]

    # expenses per (year,month,line)
    expense_per = {}
    def add_exp(year, month, line, val):
        k = (year, month, (line or "").upper())
        expense_per[k] = expense_per.get(k, 0) + (val or 0)
    for iss in issues:
        try:
            d = datetime.fromisoformat((iss["date"] or "").replace("Z", "+00:00"))
            add_exp(d.year, d.month, iss.get("line"), iss.get("total_value", 0))
        except Exception: pass
    for l in labour: add_exp(l["year"], l["month"], l["line"], l.get("amount", 0))
    for i in improvements: add_exp(i["year"], i["month"], i["line"], i.get("amount", 0))

    # Production cards per line
    production_cards = []
    for ln in lines:
        code = (ln.get("code") or ln.get("name") or "").upper()
        k = (cy, cmth, code)
        machines = prod_index.get(k, 0)
        expense = expense_per.get(k, 0)
        cpm = (expense / machines) if machines > 0 else 0
        production_cards.append({
            "line_code": code, "line_name": ln.get("name", code),
            "machines_produced": machines, "monthly_cost": round(expense, 2),
            "cost_per_machine": round(cpm, 2),
            "year": cy, "month": cmth,
        })

    return {
        "kpis": {
            # Inventory costs
            "total_inventory_value": round(inv_value, 2),
            "consumable_cost": round(cost_consumables, 2),
            "safety_cost": round(cost_safety, 2),
            "small_tool_cost": round(cost_smalltools, 2),
            # Asset costs
            "fixtures_templates_cost": round(fixtures_templates_cost, 2),
            "slings_lifting_cost": round(slings_lifting_cost, 2),
            "calibration_cost": round(cal_cost, 2),
            "labour_cost": round(labour_cost, 2),
            "improvement_cost": round(improvement_cost, 2),
            # Stock health
            "total_items": len(items),
            "low_stock": low, "critical_stock": critical, "out_of_stock": out,
            # Purchases
            "total_purchase": round(total_purchase, 2),
            "current_month_spend": round(current_month_spend, 2),
            "total_grns": len(set(p.get("grn_no", "") for p in purchases if p.get("grn_no"))),
            "total_issues": len(issues),
            # Assets
            "assets_active": len([a for a in assets if a.get("status") in ("In Service", "Spare")]),
            "tools_active": len([t for t in tools if t.get("status") in ("In Service", "Spare")]),
            # Calibration
            "cal_overdue": cal_overdue, "cal_due_soon": cal_due_soon, "cal_valid": cal_valid,
            # Audits
            "audits_completed": audits_completed, "audits_in_progress": audits_progress,
            "open_actions": open_actions,
        },
        "production_cards": production_cards,
        "by_category_value": [{"category": k, "value": round(v, 2)} for k, v in by_cat_value.items()],
        "purchase_by_category": [{"category": k, "value": round(v, 2)} for k, v in purchase_by_cat.items()],
        "purchase_by_month": [{"month": k, "value": round(v, 2)} for k, v in sorted(purchase_by_month.items())],
        "consumption_by_month": [{"month": k, "value": round(v, 2)} for k, v in sorted(consumption_by_month.items())],
        "purchase_by_supplier": [{"supplier": k, "value": round(v, 2)} for k, v in sorted(purchase_by_supplier.items(), key=lambda x: x[1], reverse=True)[:10]],
        "consumption_by_line": [{"line": k, "value": round(v, 2)} for k, v in consumption_by_line.items()],
        "top_items": top_items,
        "calibration_status_pie": [
            {"name": "Valid", "value": cal_valid},
            {"name": "Due Soon", "value": cal_due_soon},
            {"name": "Overdue", "value": cal_overdue},
        ],
        "audit_status_pie": [
            {"name": "Completed", "value": audits_completed},
            {"name": "In Progress", "value": audits_progress},
            {"name": "Open Actions", "value": open_actions},
        ],
    }

# ----------------------------------------------------------------------------
# Exports
# ----------------------------------------------------------------------------
def _xlsx(wb: Workbook, name: str):
    buf = io.BytesIO(); wb.save(buf); buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{name}"'})

def _pdf_response(elements, name: str, page_size=A4):
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=page_size)
    doc.build(elements); buf.seek(0)
    return StreamingResponse(buf, media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{name}"'})

def _table_style():
    return TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#FFC800")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.black),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("ALIGN", (0, 0), (-1, -1), "LEFT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ])

REPORT_CONFIGS = {
    "inventory": {
        "collection": "items", "title": "Inventory Report",
        "headers": ["Main Cat.", "Sub Cat.", "Item", "Unit", "Min", "Current", "Max", "Stock Status", "Lead Time", "Last Price"],
        "row": lambda x: [x.get("main_category"), x.get("sub_category"), x.get("item_name"),
                          x.get("unit"), x.get("min_stock"), x.get("current_stock"), x.get("max_stock"),
                          stock_status(x.get("current_stock", 0), x.get("min_stock", 0)),
                          x.get("lead_time_days"), x.get("last_purchase_price")],
    },
    "purchases": {
        "collection": "purchases", "title": "Purchases Report",
        "headers": ["Date", "GRN", "Invoice", "PO", "Item", "Supplier", "Qty", "Unit Price", "Total"],
        "row": lambda x: [x.get("date", "")[:10], x.get("grn_no"), x.get("invoice_number"), x.get("po_number"),
                          x.get("item_name"), x.get("supplier_name"), x.get("quantity"),
                          x.get("unit_price"), x.get("total")],
    },
    "issues": {
        "collection": "issues", "title": "Issues Report",
        "headers": ["Date", "Item", "Category", "Employee", "Line", "Station", "Qty", "Total Value"],
        "row": lambda x: [x.get("date", "")[:10], x.get("item_name"), x.get("category"),
                          x.get("employee_id"), x.get("line"), x.get("station"), x.get("quantity"), x.get("total_value")],
    },
    "assets": {
        "collection": "assets", "title": "Asset Register",
        "headers": ["Asset ID", "Main Cat.", "Sub Cat.", "Description", "Line", "Station", "Qty", "Spare", "Status"],
        "row": lambda x: [x.get("asset_id"), x.get("main_category"), x.get("sub_category"), x.get("description"),
                          x.get("line"), x.get("station"), x.get("quantity"), x.get("spare_quantity"), x.get("status")],
    },
    "calibration-due": {
        "collection": "tools", "title": "Tool Calibration Due Report",
        "headers": ["Tool ID", "Type", "Line", "Station", "Calibrated On", "Next Due", "Status"],
        "row": lambda x: [x.get("tool_id"), x.get("tool_type"), x.get("line"), x.get("station"),
                          x.get("calibrated_on"), x.get("next_calibration_due"), x.get("status")],
    },
    "production": {
        "collection": "production", "title": "Production Register",
        "headers": ["Year", "Month", "Line", "Machines Produced"],
        "row": lambda x: [x.get("year"), x.get("month"), x.get("line"), x.get("machines_produced")],
    },
    "scrap-register": {
        "collection": "scrap_register", "title": "Scrap Register",
        "headers": ["Date", "Type", "Asset ID", "Main Cat.", "Sub Cat.", "Description", "Reason", "Scrapped By"],
        "row": lambda x: [(x.get("scrapped_at") or "")[:10], x.get("ref_type"), x.get("asset_id"),
                          x.get("main_category"), x.get("sub_category"), x.get("description"),
                          x.get("scrap_reason"), x.get("scrapped_by")],
    },
    "vendor-purchases": {
        "collection": "purchases", "title": "Vendor-wise Purchase Report",
        "headers": ["Supplier", "Date", "Invoice", "PO", "Item", "Qty", "Total"],
        "row": lambda x: [x.get("supplier_name"), (x.get("date") or "")[:10], x.get("invoice_number"),
                          x.get("po_number"), x.get("item_name"), x.get("quantity"), x.get("total")],
    },
}

@api.get("/reports/{report_name}/xlsx")
async def report_xlsx(report_name: str, user=Depends(get_current_user)):
    cfg = REPORT_CONFIGS.get(report_name)
    if not cfg: raise HTTPException(status_code=404, detail="Unknown report")
    rows = await db[cfg["collection"]].find(tenant_scope(user), {"_id": 0}).to_list(20000)
    wb = Workbook(); ws = wb.active; ws.title = report_name[:31]
    ws.append(cfg["headers"])
    for r in rows: ws.append(cfg["row"](r))
    return _xlsx(wb, f"{report_name}.xlsx")

@api.get("/reports/{report_name}/pdf")
async def report_pdf(report_name: str, user=Depends(get_current_user)):
    cfg = REPORT_CONFIGS.get(report_name)
    if not cfg: raise HTTPException(status_code=404, detail="Unknown report")
    rows = await db[cfg["collection"]].find(tenant_scope(user), {"_id": 0}).to_list(20000)
    styles = getSampleStyleSheet()
    elements = [Paragraph(f"<b>{cfg['title']}</b>", styles["Title"]),
                Paragraph(f"Generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}", styles["Normal"]),
                Spacer(1, 10)]
    data = [cfg["headers"]] + [[str(c) if c is not None else "" for c in cfg["row"](r)] for r in rows]
    t = Table(data, repeatRows=1); t.setStyle(_table_style())
    elements.append(t)
    return _pdf_response(elements, f"{report_name}.pdf", page_size=landscape(A4))

# Back-compat shortcuts (existing UI uses these)
@api.get("/export/inventory")
async def export_inventory(user=Depends(get_current_user)): return await report_xlsx("inventory", user)
@api.get("/export/purchases")
async def export_purchases(user=Depends(get_current_user)): return await report_xlsx("purchases", user)
@api.get("/export/issues")
async def export_issues(user=Depends(get_current_user)): return await report_xlsx("issues", user)
@api.get("/export/assets")
async def export_assets(user=Depends(get_current_user)): return await report_xlsx("assets", user)

# ----------------------------------------------------------------------------
# Seeding
# ----------------------------------------------------------------------------
DEFAULT_LINES = [{"name": "Excavator", "code": "EXC"}, {"name": "Road Machinery", "code": "RM"},
    {"name": "Wheel Loader", "code": "WL"}, {"name": "Pneumatic Tyres", "code": "PT"}]
DEFAULT_STATIONS = [("EXC-ST01", "EXC"), ("EXC-ST02", "EXC"), ("EXC-ST03", "EXC"),
    ("RM-ST01", "RM"), ("RM-ST02", "RM"), ("WL-ST01", "WL"), ("WL-ST02", "WL"), ("PT-ST01", "PT")]
DEFAULT_BRANDS = ["Atlas Copco", "Norbar", "Gedore", "Stanley", "Taparia", "Bosch", "Makita", "DeWalt", "SKF", "Crosby"]
DEFAULT_TOOL_TYPES = TOOL_TYPES
DEFAULT_CATEGORIES = [
    ("Consumables", "Grinding Wheels"), ("Consumables", "Cutting Discs"),
    ("Consumables", "Drill Bits"), ("Consumables", "Lubricants"),
    ("Safety", "Safety Gloves"), ("Safety", "Safety Shoes"),
    ("Safety", "Helmets"), ("Safety", "Goggles"),
    ("Small Tools", "Socket"), ("Small Tools", "Ring Spanner"),
    ("Small Tools", "Allen Key"), ("Small Tools", "Hammer"),
]
DEFAULT_SUPPLIERS = [
    {"name": "ABC Engineering", "contact_person": "Ravi Kumar", "mobile": "9876543210", "email": "sales@abceng.com"},
    {"name": "Prime Industrial Tools", "contact_person": "Suresh", "mobile": "9988776655", "email": "info@primetools.com"},
    {"name": "Precision Calibration Services", "contact_person": "Manjunath", "mobile": "9123456789", "email": "support@precisioncal.com"},
    {"name": "Industrial Safety Solutions", "contact_person": "Vinod", "mobile": "9012345678", "email": "sales@iss.com"},
    {"name": "Universal Engineering Works", "contact_person": "Harish", "mobile": "9090909090", "email": "enquiry@uew.com"},
]
DEFAULT_EMPLOYEES = [
    ("EMP001", "Sagar Kumar", "Tool Crib", "Tool Manager", "Tool Manager"),
    ("EMP002", "Ravi Kumar", "Stores", "Store Keeper", "Store Keeper"),
    ("EMP003", "Mahesh R", "Maintenance", "Maintenance Engineer", "Maintenance Engineer"),
    ("EMP004", "Prakash S", "Production", "Supervisor", "Production Supervisor"),
    ("EMP005", "Manoj K", "Quality", "Auditor", "Auditor"),
]

async def _ensure_tenant_field(coll, tid=DEFAULT_TENANT_ID):
    await db[coll].update_many({"tenant_id": {"$exists": False}}, {"$set": {"tenant_id": tid}})

async def seed_data():
    if not await db.tenants.find_one({"id": DEFAULT_TENANT_ID}):
        await db.tenants.insert_one({"id": DEFAULT_TENANT_ID, "name": "VOLVO", "code": "VOLVO",
            "description": "Default VOLVO plant", "created_at": now_utc()})

    for c in ["users", "items", "suppliers", "lines", "stations", "brands", "tool_types",
              "categories", "purchases", "grns", "issues", "company_settings",
              "assets", "tools", "tool_calibrations", "audits", "production",
              "labour_costs", "improvement_costs", "scrap_register", "action_items", "documents"]:
        await _ensure_tenant_field(c)

    # SuperAdmin
    if not await db.users.find_one({"employee_id": "SUPER001"}):
        await db.users.insert_one({"id": new_id(), "employee_id": "SUPER001", "name": "Super Administrator",
            "department": "HQ", "designation": "Super Admin", "role": "SuperAdmin",
            "tenant_id": DEFAULT_TENANT_ID, "password_hash": hash_password("Super@123"), "created_at": now_utc()})

    # Admin
    if not await db.users.find_one({"employee_id": "ADMIN001"}):
        await db.users.insert_one({"id": new_id(), "employee_id": "ADMIN001", "name": "System Administrator",
            "department": "IT", "designation": "Administrator", "role": "Administrator",
            "tenant_id": DEFAULT_TENANT_ID, "password_hash": hash_password("Admin@123"), "created_at": now_utc()})

    for emp_id, name, dept, design, role in DEFAULT_EMPLOYEES:
        if not await db.users.find_one({"employee_id": emp_id}):
            await db.users.insert_one({"id": new_id(), "employee_id": emp_id, "name": name,
                "department": dept, "designation": design, "role": role,
                "tenant_id": DEFAULT_TENANT_ID,
                "password_hash": hash_password("Volvo@123"), "created_at": now_utc()})

    for line in DEFAULT_LINES:
        if not await db.lines.find_one({"code": line["code"], "tenant_id": DEFAULT_TENANT_ID}):
            await db.lines.insert_one({"id": new_id(), **line, "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})
    for code, parent in DEFAULT_STATIONS:
        if not await db.stations.find_one({"code": code, "tenant_id": DEFAULT_TENANT_ID}):
            await db.stations.insert_one({"id": new_id(), "name": code, "code": code, "parent": parent,
                "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})
    for b in DEFAULT_BRANDS:
        if not await db.brands.find_one({"name": b, "tenant_id": DEFAULT_TENANT_ID}):
            await db.brands.insert_one({"id": new_id(), "name": b, "code": "", "parent": "",
                "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})
    for t in DEFAULT_TOOL_TYPES:
        if not await db.tool_types.find_one({"name": t, "tenant_id": DEFAULT_TENANT_ID}):
            await db.tool_types.insert_one({"id": new_id(), "name": t, "code": "", "parent": "",
                "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})
    for main, sub in DEFAULT_CATEGORIES:
        if not await db.categories.find_one({"name": sub, "parent": main, "tenant_id": DEFAULT_TENANT_ID}):
            await db.categories.insert_one({"id": new_id(), "name": sub, "parent": main, "code": "",
                "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})
    for s in DEFAULT_SUPPLIERS:
        if not await db.suppliers.find_one({"name": s["name"], "tenant_id": DEFAULT_TENANT_ID}):
            await db.suppliers.insert_one({"id": new_id(), **s, "address": "", "gst": "",
                "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})
    if not await db.company_settings.find_one({"tenant_id": DEFAULT_TENANT_ID}):
        await db.company_settings.insert_one({"id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
            "company_name": "VOLVO", "currency": "INR", "financial_year": "April-March",
            "logo_url": "", "theme": "dark", "created_at": now_utc()})

    # sample items
    if await db.items.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        sample = [
            ("Consumables", "Grinding Wheels", "Grinding Wheel 4 inch", "DC Wheel for angle grinder", "Nos", 20, 100, 45, 7, 125),
            ("Consumables", "Cutting Discs", "Cutting Disc 14 inch", "High-speed cutting disc", "Nos", 15, 60, 8, 10, 220),
            ("Consumables", "Drill Bits", "HSS Drill Bit Set", "Mixed sizes 1-13mm", "Set", 5, 20, 12, 15, 850),
            ("Consumables", "Lubricants", "Industrial Grease 1kg", "Multi-purpose lithium grease", "Kg", 10, 50, 4, 5, 320),
            ("Safety", "Safety Gloves", "Cut Resistant Gloves Lvl5", "Kevlar lined", "Pair", 100, 500, 240, 14, 145),
            ("Safety", "Safety Shoes", "Steel Toe Safety Shoes", "ISI marked, anti-slip", "Pair", 30, 120, 22, 21, 1850),
            ("Safety", "Helmets", "Industrial Hard Hat", "ABS shell, ratchet harness", "Nos", 50, 200, 65, 10, 320),
            ("Safety", "Goggles", "Anti-fog Safety Goggles", "UV protection", "Nos", 80, 300, 0, 7, 95),
            ("Small Tools", "Socket", "Socket Set 1/2 Drive 24pc", "6mm-32mm chrome vanadium", "Set", 5, 15, 9, 30, 4200),
            ("Small Tools", "Ring Spanner", "Ring Spanner Set 12pc", "8mm-32mm DIN", "Set", 8, 25, 11, 14, 2800),
            ("Small Tools", "Allen Key", "Allen Key Set 9pc", "Hex 1.5-10mm long arm", "Set", 10, 30, 4, 7, 420),
            ("Small Tools", "Hammer", "Ball Peen Hammer 500g", "Wooden handle", "Nos", 6, 20, 7, 10, 285),
        ]
        for m, s, n, d, u, mn, mx, c, lt, pr in sample:
            await db.items.insert_one({"id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                "main_category": m, "sub_category": s, "item_name": n, "description": d,
                "unit": u, "min_stock": mn, "max_stock": mx, "current_stock": c,
                "lead_time_days": lt, "storage_location": "Rack A", "remarks": "", "image_url": "",
                "last_purchase_price": pr, "last_purchase_date": now_utc(), "created_at": now_utc()})

    if await db.purchases.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        items = await db.items.find({"tenant_id": DEFAULT_TENANT_ID}, {"_id": 0}).to_list(100)
        suppliers = await db.suppliers.find({"tenant_id": DEFAULT_TENANT_ID}, {"_id": 0}).to_list(20)
        if items and suppliers:
            import random
            from datetime import timedelta as _td
            now = datetime.now(timezone.utc)
            for i in range(40):
                it = random.choice(items); sup = random.choice(suppliers)
                qty = random.randint(5, 60); price = float(it.get("last_purchase_price", 100)) * random.uniform(0.9, 1.15)
                date = (now - _td(days=random.randint(0, 180))).isoformat()
                await db.purchases.insert_one({"id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                    "item_id": it["id"], "item_name": it["item_name"],
                    "supplier_id": sup["id"], "supplier_name": sup["name"],
                    "quantity": qty, "unit_price": round(price, 2), "total": round(price * qty, 2),
                    "po_number": f"PO-{1000+i}", "invoice_number": f"INV-{2000+i}",
                    "grn_no": f"GRN-SEED-{i:04d}", "category": it["main_category"], "date": date})
            lines = ["EXC", "RM", "WL", "PT"]
            for i in range(60):
                it = random.choice(items); qty = random.randint(1, 8); ln = random.choice(lines)
                date = (now - _td(days=random.randint(0, 90))).isoformat()
                await db.issues.insert_one({"id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                    "item_id": it["id"], "item_name": it["item_name"], "category": it["main_category"],
                    "employee_id": random.choice(["EMP001", "EMP002", "EMP003", "EMP004"]),
                    "line": ln, "station": f"{ln}-ST0{random.randint(1,3)}",
                    "quantity": qty, "unit_price": float(it.get("last_purchase_price", 100)),
                    "total_value": float(it.get("last_purchase_price", 100)) * qty,
                    "approved_by": "EMP004", "remarks": "Production",
                    "issued_by": "Store Keeper", "issued_by_emp": "EMP002", "date": date})

    # Seed new-schema Assets
    if await db.assets.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        sample_assets = [
            # main, sub, asset_id, desc, line, station, qty, spare, drawing_avail
            ("Fixtures & Templates", "Fixture", "FIX-001", "Excavator Boom Welding Fixture", "EXC", "EXC-ST01", 1, 0, True),
            ("Fixtures & Templates", "Fixture", "FIX-002", "RM Chassis Holding Fixture", "RM", "RM-ST01", 1, 0, True),
            ("Fixtures & Templates", "Template", "TPL-001", "EXC Bucket Drilling Template", "EXC", "EXC-ST02", 2, 1, True),
            ("Fixtures & Templates", "Template", "TPL-002", "WL Frame Marking Template", "WL", "WL-ST01", 1, 0, False),
            ("Slings", "Chain Sling", "SLG-CHN-001", "Chain Sling 10T 2-leg", "WL", "WL-ST02", 2, 1, False),
            ("Slings", "Chain Sling", "SLG-CHN-002", "Chain Sling 5T 4-leg", "EXC", "EXC-ST01", 1, 0, False),
            ("Slings", "Belt Sling", "SLG-BLT-001", "Polyester Belt Sling 3T", "WL", "WL-ST01", 3, 2, False),
            ("Slings", "Wire Rope Sling", "SLG-WRS-001", "Wire Rope Sling 5T", "EXC", "EXC-ST02", 2, 1, False),
            ("Lifting Tackles", "Eye Bolt", "LFT-EYE-001", "Eye Bolt M20", "EXC", "EXC-ST03", 4, 2, False),
            ("Lifting Tackles", "Eye Bolt", "LFT-EYE-002", "Eye Bolt M16", "RM", "RM-ST02", 4, 1, False),
            ("Lifting Tackles", "D Shackle", "LFT-DSH-001", "D Shackle 6.5T", "WL", "WL-ST02", 6, 3, False),
            ("Lifting Tackles", "Bow Shackle", "LFT-BSH-001", "Bow Shackle 12T", "WL", "WL-ST01", 4, 2, False),
            ("Special Tools", "Special Tool", "ST-001", "Hydraulic Cylinder Press Setter", "EXC", "EXC-ST01", 1, 0, True),
            ("Special Tools", "Special Tool", "ST-002", "Track Pin Alignment Jig", "EXC", "EXC-ST03", 1, 0, True),
        ]
        for main, sub, aid, desc, ln, st, qty, sp, drw in sample_assets:
            d = {"id": new_id(), "tenant_id": DEFAULT_TENANT_ID, "asset_id": aid,
                 "main_category": main, "sub_category": sub, "description": desc,
                 "line": ln, "station": st, "quantity": qty, "spare_quantity": sp,
                 "supplier": "OEM Direct", "supplier_contact": "9876543210", "supplier_email": "sales@oem.com",
                 "drawing_available": drw, "drawing_url": "",
                 "image_url": "", "remarks": "",
                 "status": "In Service" if ln else "Spare",
                 "created_at": now_utc()}
            d["qr_code"] = qr_png_base64(f"VOLVO|{DEFAULT_TENANT_ID}|ASSET|{aid}")
            await db.assets.insert_one(d)

    # Seed Tools
    if await db.tools.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        from datetime import timedelta as _td
        import random
        sample_tools = [
            # tool_id, unique_id, tool_type, head_size, torque, range, brand, status, line, station
            ("TQ-001", "EX-AO1-T15", "Torque Wrench", "1/2 inch", "10-100 Nm", "10-100", "Norbar", "In Service", "EXC", "EXC-ST01"),
            ("TQ-002", "EX-AO1-T16","Torque Wrench", "3/4 inch", "50-300 Nm", "50-300", "Gedore", "In Service", "RM", "RM-ST01"),
            ("TQ-003", "EX-AO1-T17","Torque Wrench", "1/2 inch", "20-150 Nm", "20-150", "Norbar", "Spare", "", ""),
            ("TG-001", "EX-AO1-T18","Torque Gun", "1/2 inch", "200-800 Nm", "200-800", "Atlas Copco", "In Service", "WL", "WL-ST01"),
            ("TG-002", "EX-AO1-T19","Torque Gun", "3/4 inch", "500-1500 Nm", "500-1500", "Atlas Copco", "Spare", "", ""),
            ("IW-001", "EX-AO1-T20","Impact Wrench", "1/2 inch", "—", "—", "Bosch", "In Service", "EXC", "EXC-ST02"),
            ("IW-002", "EX-AO1-T21","Impact Wrench", "3/4 inch", "—", "—", "Makita", "Spare", "", ""),
            ("EG-001", "EX-AO1-T22","Electric Gun", "1/4 inch", "5-25 Nm", "5-25", "Bosch", "In Service", "PT", "PT-ST01"),
            ("PG-001", "EX-AO1-T23","Pneumatic Gun", "1/2 inch", "200-600 Nm", "200-600", "Atlas Copco", "Under Calibration", "RM", "RM-ST02"),
            ("PG-002", "EX-AO1-T24","Pneumatic Gun", "1/2 inch", "100-400 Nm", "100-400", "Atlas Copco", "Damaged", "WL", "WL-ST02"),
        ]
        now = datetime.now(timezone.utc)
        for tid, tt, hs, tv, rng, br, status, ln, st in sample_tools:
            d = {"id": new_id(), "tenant_id": DEFAULT_TENANT_ID, "tool_id": tid,
                 "unique_id": f"TC-{new_id()[:8].upper()}", "tool_type": tt,
                 "head_size": hs, "torque_value": tv, "tool_range": rng, "brand": br,
                 "line": ln, "station": st, "status": status,
                 "remarks": "", "image_url": "", "calibration_frequency_days": 365,
                 "calibration_vendor": "Precision Calibration Services" if status == "In Service" else "",
                 "certificate_url": "", "created_at": now_utc()}
            if status == "In Service":
                cal_date = (now - _td(days=random.randint(30, 350))).strftime("%Y-%m-%d")
                d["calibrated_on"] = cal_date
                d["next_calibration_due"] = (datetime.fromisoformat(cal_date) + _td(days=365)).strftime("%Y-%m-%d")
            else:
                d["calibrated_on"] = None; d["next_calibration_due"] = None
            d["qr_code"] = qr_png_base64(f"VOLVO|{DEFAULT_TENANT_ID}|TOOL|{tid}")
            await db.tools.insert_one(d)

    # Seed Production
    if await db.production.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        import random
        cy = datetime.now(timezone.utc).year
        for ln in ["EXC", "RM", "WL", "PT"]:
            base = {"EXC": 18, "RM": 12, "WL": 14, "PT": 24}[ln]
            for m in range(1, datetime.now(timezone.utc).month + 1):
                await db.production.insert_one({"id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                    "year": cy, "month": m, "line": ln,
                    "machines_produced": base + random.randint(-3, 5),
                    "created_at": now_utc(), "created_by": "ADMIN001"})

    # Seed labour & improvement costs
    if await db.labour_costs.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        import random
        cy = datetime.now(timezone.utc).year
        for ln in ["EXC", "RM", "WL", "PT"]:
            for m in range(1, datetime.now(timezone.utc).month + 1):
                await db.labour_costs.insert_one({"id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                    "year": cy, "month": m, "line": ln,
                    "amount": random.randint(80000, 180000),
                    "description": "Monthly labour", "created_at": now_utc(),
                    "created_by": "ADMIN001"})
    if await db.improvement_costs.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        import random
        cy = datetime.now(timezone.utc).year
        for ln in ["EXC", "RM", "WL", "PT"]:
            for m in [3, 5, 7, datetime.now(timezone.utc).month]:
                if m > datetime.now(timezone.utc).month: continue
                await db.improvement_costs.insert_one({"id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                    "year": cy, "month": m, "line": ln,
                    "amount": random.randint(15000, 65000),
                    "description": "Kaizen / 5S", "created_at": now_utc(),
                    "created_by": "ADMIN001"})

    logger.info("Seed ensured")

@app.on_event("startup")
async def startup():
    await db.users.create_index("employee_id", unique=True)
    await db.assets.create_index([("tenant_id", 1), ("asset_id", 1)], unique=True)
    await db.tools.create_index([("tenant_id", 1), ("tool_id", 1)], unique=True)
    await db.production.create_index([("tenant_id", 1), ("year", 1), ("month", 1), ("line", 1)], unique=True)
    await db.grns.create_index([("tenant_id", 1), ("invoice_number", 1), ("po_number", 1)], unique=True)
    await seed_data()
    logger.info("VOLVO Tool Crib API started v2.0")

@app.on_event("shutdown")
async def shutdown(): client.close()

@api.get("/")
async def root(): return {"app": "VOLVO Tool Crib", "status": "ok", "version": "2.0"}

app.include_router(api)
app.add_middleware(CORSMiddleware, allow_origin_regex=".*", allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"], expose_headers=["Content-Disposition"])
