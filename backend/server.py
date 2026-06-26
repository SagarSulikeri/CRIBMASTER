"""
VOLVO Tool Crib, Asset Management & Cost Management System
Backend - FastAPI + MongoDB (multi-tenant)
"""

from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import io
import uuid
import base64
import logging
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any

import bcrypt
import jwt
import qrcode
from openpyxl import Workbook
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel

# ----------------------------------------------------------------------------
# Config
# ----------------------------------------------------------------------------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = 60 * 8  # 8h shift

DEFAULT_TENANT_ID = "tenant-volvo"

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger("volvo")

app = FastAPI(title="VOLVO Tool Crib API")
api = APIRouter(prefix="/api")


# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------
def now_utc() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, employee_id: str, role: str, tenant_id: str) -> str:
    payload = {
        "sub": user_id,
        "employee_id": employee_id,
        "role": role,
        "tenant_id": tenant_id,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_MINUTES),
        "type": "access",
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


async def get_current_user(request: Request) -> Dict[str, Any]:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        # tenant override via header for super admin
        tid_header = request.headers.get("X-Tenant-Id")
        if tid_header and user.get("role") == "SuperAdmin":
            user["tenant_id"] = tid_header
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


def require_roles(*roles: str):
    async def checker(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        if not roles:
            return user
        if user.get("role") == "SuperAdmin":
            return user
        if user.get("role") in roles:
            return user
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return checker


def tenant_scope(user: Dict[str, Any], extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    q = {"tenant_id": user.get("tenant_id", DEFAULT_TENANT_ID)}
    if extra:
        q.update(extra)
    return q


def stamp_tenant(user: Dict[str, Any], doc: Dict[str, Any]) -> Dict[str, Any]:
    doc["tenant_id"] = user.get("tenant_id", DEFAULT_TENANT_ID)
    return doc


def stock_status(current: int, minimum: int) -> str:
    if current <= 0:
        return "Out"
    if current < minimum:
        return "Critical"
    if current < minimum * 1.5:
        return "Low"
    return "Healthy"


def qr_png_base64(data: str) -> str:
    img = qrcode.make(data)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


# ----------------------------------------------------------------------------
# Models
# ----------------------------------------------------------------------------
class LoginPayload(BaseModel):
    employee_id: str
    password: str


class UserCreate(BaseModel):
    employee_id: str
    name: str
    password: str
    department: Optional[str] = ""
    designation: Optional[str] = ""
    role: str = "Viewer"
    tenant_id: Optional[str] = None  # admin can specify


class TenantCreate(BaseModel):
    name: str
    code: str
    description: Optional[str] = ""


class ItemCreate(BaseModel):
    main_category: str
    sub_category: str
    item_name: str
    description: Optional[str] = ""
    unit: str = "Nos"
    min_stock: int = 0
    max_stock: int = 0
    current_stock: int = 0
    lead_time_days: int = 7
    storage_location: Optional[str] = ""
    remarks: Optional[str] = ""
    image_url: Optional[str] = ""


class ItemUpdate(BaseModel):
    main_category: Optional[str] = None
    sub_category: Optional[str] = None
    item_name: Optional[str] = None
    description: Optional[str] = None
    unit: Optional[str] = None
    min_stock: Optional[int] = None
    max_stock: Optional[int] = None
    lead_time_days: Optional[int] = None
    storage_location: Optional[str] = None
    remarks: Optional[str] = None
    image_url: Optional[str] = None


class GRNLine(BaseModel):
    item_id: str
    quantity: int
    unit_price: float


class GRNCreate(BaseModel):
    supplier_id: str
    invoice_number: str
    po_number: str
    remarks: Optional[str] = ""
    lines: List[GRNLine]


class IssueCreate(BaseModel):
    item_id: str
    employee_id: str
    line: str
    station: Optional[str] = ""
    quantity: int
    approved_by: Optional[str] = ""
    remarks: Optional[str] = ""


class SupplierCreate(BaseModel):
    name: str
    contact_person: Optional[str] = ""
    mobile: Optional[str] = ""
    email: Optional[str] = ""
    address: Optional[str] = ""
    gst: Optional[str] = ""


class GenericName(BaseModel):
    name: str
    code: Optional[str] = ""
    parent: Optional[str] = ""


class CompanySettingsUpdate(BaseModel):
    company_name: Optional[str] = None
    currency: Optional[str] = None
    financial_year: Optional[str] = None
    logo_url: Optional[str] = None
    theme: Optional[str] = None


class AssetCreate(BaseModel):
    asset_type: str  # Fixture, Sling, Big Asset, Machine
    asset_code: str  # unique code e.g. FIX-001
    name: str
    description: Optional[str] = ""
    line: Optional[str] = ""
    station: Optional[str] = ""
    location: Optional[str] = ""
    brand: Optional[str] = ""
    model: Optional[str] = ""
    serial_number: Optional[str] = ""
    purchase_date: Optional[str] = ""
    purchase_value: float = 0.0
    supplier: Optional[str] = ""
    calibration_required: bool = False
    calibration_frequency_days: int = 365
    last_calibration_date: Optional[str] = ""
    safe_working_load: Optional[str] = ""
    remarks: Optional[str] = ""
    image_url: Optional[str] = ""


class AssetUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    line: Optional[str] = None
    station: Optional[str] = None
    location: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    purchase_date: Optional[str] = None
    purchase_value: Optional[float] = None
    supplier: Optional[str] = None
    calibration_required: Optional[bool] = None
    calibration_frequency_days: Optional[int] = None
    last_calibration_date: Optional[str] = None
    safe_working_load: Optional[str] = None
    remarks: Optional[str] = None
    image_url: Optional[str] = None
    status: Optional[str] = None  # Active, Under Maintenance, Retired


class CalibrationRecord(BaseModel):
    asset_id: str
    calibration_date: str
    next_due_date: Optional[str] = None
    certificate_no: Optional[str] = ""
    calibrated_by: Optional[str] = ""
    cost: float = 0.0
    result: str = "Pass"  # Pass/Fail
    remarks: Optional[str] = ""
    certificate_url: Optional[str] = ""  # base64 image/pdf


class AuditCreate(BaseModel):
    line: str
    audit_date: str
    auditor_emp: str
    notes: Optional[str] = ""


class AuditItemCheck(BaseModel):
    item_id: str
    expected_qty: int
    actual_qty: int
    photo_url: Optional[str] = ""
    remarks: Optional[str] = ""


class AuditSubmit(BaseModel):
    items: List[AuditItemCheck]


class DowntimeCreate(BaseModel):
    machine_id: str  # asset_id
    line: str
    start_time: str
    end_time: Optional[str] = ""
    reason: str
    category: str  # Mechanical, Electrical, Tool, Material, Operator
    fixed_by: Optional[str] = ""
    downtime_minutes: int = 0
    cost_impact: float = 0.0
    remarks: Optional[str] = ""


class TrainingCreate(BaseModel):
    employee_id: str
    training_name: str
    category: str  # Safety, Technical, Quality, Compliance
    trainer: Optional[str] = ""
    date: str
    valid_until: Optional[str] = ""
    score: Optional[float] = None
    status: str = "Completed"  # Scheduled, Completed, Expired
    certificate_url: Optional[str] = ""
    remarks: Optional[str] = ""


class DocumentCreate(BaseModel):
    name: str
    category: str  # SOP, Drawing, Certificate, Manual, Policy
    description: Optional[str] = ""
    file_url: str  # base64 data URL
    file_type: Optional[str] = ""
    tags: List[str] = []
    related_to: Optional[str] = ""


# Track failed login attempts (in-memory; for prod use Redis)
_failed_attempts: Dict[str, Dict[str, Any]] = {}
LOCKOUT_THRESHOLD = 5
LOCKOUT_MINUTES = 15


# ----------------------------------------------------------------------------
# Auth
# ----------------------------------------------------------------------------
@api.post("/auth/login")
async def login(payload: LoginPayload, response: Response):
    emp_id = payload.employee_id.strip().upper()
    info = _failed_attempts.get(emp_id)
    if info and info["count"] >= LOCKOUT_THRESHOLD:
        elapsed = (datetime.now(timezone.utc) - info["last"]).total_seconds()
        if elapsed < LOCKOUT_MINUTES * 60:
            remaining = int(LOCKOUT_MINUTES - elapsed / 60)
            raise HTTPException(status_code=429, detail=f"Account locked. Try again in {remaining} min.")
        _failed_attempts.pop(emp_id, None)

    user = await db.users.find_one({"employee_id": emp_id}, {"_id": 0})
    if not user or not verify_password(payload.password, user["password_hash"]):
        _failed_attempts[emp_id] = {
            "count": (info["count"] + 1) if info else 1,
            "last": datetime.now(timezone.utc),
        }
        raise HTTPException(status_code=401, detail="Invalid Employee ID or Password")

    _failed_attempts.pop(emp_id, None)
    token = create_access_token(user["id"], user["employee_id"], user["role"], user.get("tenant_id", DEFAULT_TENANT_ID))
    response.set_cookie(
        key="access_token", value=token, httponly=True, secure=False,
        samesite="lax", max_age=ACCESS_TOKEN_MINUTES * 60, path="/",
    )
    user.pop("password_hash", None)
    return {"user": user, "access_token": token}


@api.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/")
    return {"ok": True}


@api.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return user


@api.post("/auth/users")
async def create_user(payload: UserCreate, admin=Depends(require_roles("Administrator"))):
    emp_id = payload.employee_id.strip().upper()
    if await db.users.find_one({"employee_id": emp_id}):
        raise HTTPException(status_code=400, detail="Employee ID already exists")
    tid = payload.tenant_id or admin.get("tenant_id", DEFAULT_TENANT_ID)
    user = {
        "id": new_id(),
        "employee_id": emp_id,
        "name": payload.name,
        "department": payload.department,
        "designation": payload.designation,
        "role": payload.role,
        "tenant_id": tid,
        "password_hash": hash_password(payload.password),
        "created_at": now_utc(),
    }
    await db.users.insert_one(user)
    user.pop("password_hash", None)
    user.pop("_id", None)
    return user


@api.get("/auth/users")
async def list_users(user=Depends(get_current_user)):
    # scope to tenant unless SuperAdmin
    q = {} if user.get("role") == "SuperAdmin" else {"tenant_id": user.get("tenant_id")}
    users = await db.users.find(q, {"_id": 0, "password_hash": 0}).to_list(2000)
    return users


# ----------------------------------------------------------------------------
# Tenants
# ----------------------------------------------------------------------------
@api.get("/tenants")
async def list_tenants(user=Depends(get_current_user)):
    if user.get("role") not in ("SuperAdmin", "Administrator"):
        # return only own tenant for non-admins
        t = await db.tenants.find_one({"id": user.get("tenant_id")}, {"_id": 0})
        return [t] if t else []
    return await db.tenants.find({}, {"_id": 0}).to_list(500)


@api.post("/tenants")
async def create_tenant(payload: TenantCreate, _=Depends(require_roles("SuperAdmin"))):
    tid = f"tenant-{payload.code.lower()}"
    if await db.tenants.find_one({"id": tid}):
        raise HTTPException(status_code=400, detail="Tenant code already exists")
    doc = {
        "id": tid,
        "name": payload.name,
        "code": payload.code.upper(),
        "description": payload.description,
        "created_at": now_utc(),
    }
    await db.tenants.insert_one(doc.copy())
    # seed default company settings for tenant
    await db.company_settings.insert_one({
        "id": new_id(),
        "tenant_id": tid,
        "company_name": payload.name,
        "currency": "INR",
        "financial_year": "April-March",
        "logo_url": "",
        "theme": "dark",
        "created_at": now_utc(),
    })
    doc.pop("_id", None)
    return doc


@api.delete("/tenants/{tid}")
async def delete_tenant(tid: str, _=Depends(require_roles("SuperAdmin"))):
    if tid == DEFAULT_TENANT_ID:
        raise HTTPException(status_code=400, detail="Cannot delete default tenant")
    await db.tenants.delete_one({"id": tid})
    return {"deleted": True}


# ----------------------------------------------------------------------------
# Master Data
# ----------------------------------------------------------------------------
async def _generic_list(collection: str, user: Dict[str, Any]):
    return await db[collection].find(tenant_scope(user), {"_id": 0}).to_list(2000)


async def _generic_create(collection: str, doc: Dict[str, Any], user: Dict[str, Any]):
    doc["id"] = new_id()
    doc["created_at"] = now_utc()
    stamp_tenant(user, doc)
    await db[collection].insert_one(doc)
    doc.pop("_id", None)
    return doc


async def _generic_delete(collection: str, item_id: str, user: Dict[str, Any]):
    res = await db[collection].delete_one(tenant_scope(user, {"id": item_id}))
    return {"deleted": res.deleted_count}


@api.get("/suppliers")
async def list_suppliers(user=Depends(get_current_user)):
    return await _generic_list("suppliers", user)


@api.post("/suppliers")
async def create_supplier(payload: SupplierCreate, user=Depends(get_current_user)):
    return await _generic_create("suppliers", payload.model_dump(), user)


@api.delete("/suppliers/{sid}")
async def delete_supplier(sid: str, user=Depends(get_current_user)):
    return await _generic_delete("suppliers", sid, user)


@api.get("/lines")
async def list_lines(user=Depends(get_current_user)):
    return await _generic_list("lines", user)


@api.post("/lines")
async def create_line(payload: GenericName, user=Depends(get_current_user)):
    return await _generic_create("lines", payload.model_dump(), user)


@api.delete("/lines/{lid}")
async def delete_line(lid: str, user=Depends(get_current_user)):
    return await _generic_delete("lines", lid, user)


@api.get("/stations")
async def list_stations(user=Depends(get_current_user)):
    return await _generic_list("stations", user)


@api.post("/stations")
async def create_station(payload: GenericName, user=Depends(get_current_user)):
    return await _generic_create("stations", payload.model_dump(), user)


@api.delete("/stations/{sid}")
async def delete_station(sid: str, user=Depends(get_current_user)):
    return await _generic_delete("stations", sid, user)


@api.get("/brands")
async def list_brands(user=Depends(get_current_user)):
    return await _generic_list("brands", user)


@api.post("/brands")
async def create_brand(payload: GenericName, user=Depends(get_current_user)):
    return await _generic_create("brands", payload.model_dump(), user)


@api.delete("/brands/{bid}")
async def delete_brand(bid: str, user=Depends(get_current_user)):
    return await _generic_delete("brands", bid, user)


@api.get("/tool-types")
async def list_tool_types(user=Depends(get_current_user)):
    return await _generic_list("tool_types", user)


@api.post("/tool-types")
async def create_tool_type(payload: GenericName, user=Depends(get_current_user)):
    return await _generic_create("tool_types", payload.model_dump(), user)


@api.delete("/tool-types/{tid}")
async def delete_tool_type(tid: str, user=Depends(get_current_user)):
    return await _generic_delete("tool_types", tid, user)


@api.get("/categories")
async def list_categories(user=Depends(get_current_user)):
    return await _generic_list("categories", user)


@api.post("/categories")
async def create_category(payload: GenericName, user=Depends(get_current_user)):
    return await _generic_create("categories", payload.model_dump(), user)


@api.delete("/categories/{cid}")
async def delete_category(cid: str, user=Depends(get_current_user)):
    return await _generic_delete("categories", cid, user)


@api.get("/company")
async def get_company(user=Depends(get_current_user)):
    doc = await db.company_settings.find_one(tenant_scope(user), {"_id": 0})
    if not doc:
        doc = {
            "id": new_id(),
            "tenant_id": user.get("tenant_id"),
            "company_name": "VOLVO",
            "currency": "INR",
            "financial_year": "April-March",
            "logo_url": "",
            "theme": "dark",
        }
        await db.company_settings.insert_one(doc.copy())
        doc.pop("_id", None)
    return doc


@api.put("/company")
async def update_company(payload: CompanySettingsUpdate, user=Depends(get_current_user)):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if updates:
        await db.company_settings.update_one(
            tenant_scope(user), {"$set": updates}, upsert=True
        )
    return await get_company(user)


# ----------------------------------------------------------------------------
# Inventory (Module 1)
# ----------------------------------------------------------------------------
@api.get("/items")
async def list_items(user=Depends(get_current_user)):
    items = await db.items.find(tenant_scope(user), {"_id": 0}).to_list(5000)
    for it in items:
        it["stock_status"] = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
    return items


@api.post("/items")
async def create_item(payload: ItemCreate, user=Depends(get_current_user)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc()
    doc["last_purchase_price"] = 0.0
    doc["last_purchase_date"] = None
    stamp_tenant(user, doc)
    await db.items.insert_one(doc.copy())
    doc.pop("_id", None)
    doc["stock_status"] = stock_status(doc["current_stock"], doc["min_stock"])
    return doc


@api.put("/items/{item_id}")
async def update_item(item_id: str, payload: ItemUpdate, user=Depends(get_current_user)):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    res = await db.items.update_one(tenant_scope(user, {"id": item_id}), {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Item not found")
    doc = await db.items.find_one(tenant_scope(user, {"id": item_id}), {"_id": 0})
    doc["stock_status"] = stock_status(doc.get("current_stock", 0), doc.get("min_stock", 0))
    return doc


@api.delete("/items/{item_id}")
async def delete_item(item_id: str, user=Depends(get_current_user)):
    res = await db.items.delete_one(tenant_scope(user, {"id": item_id}))
    return {"deleted": res.deleted_count}


@api.get("/items/{item_id}/details")
async def item_details(item_id: str, user=Depends(get_current_user)):
    item = await db.items.find_one(tenant_scope(user, {"id": item_id}), {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    item["stock_status"] = stock_status(item.get("current_stock", 0), item.get("min_stock", 0))
    purchases = await db.purchases.find(
        tenant_scope(user, {"item_id": item_id}), {"_id": 0}
    ).sort("date", -1).to_list(500)
    suppliers = {s["id"]: s for s in await db.suppliers.find(tenant_scope(user), {"_id": 0}).to_list(2000)}
    supplier_map: Dict[str, Dict[str, Any]] = {}
    for p in purchases:
        sid = p.get("supplier_id")
        s = suppliers.get(sid, {})
        p["supplier_name"] = s.get("name", "Unknown")
        bucket = supplier_map.setdefault(sid, {
            "supplier_id": sid, "supplier_name": s.get("name", "Unknown"),
            "contact_person": s.get("contact_person", ""), "mobile": s.get("mobile", ""),
            "email": s.get("email", ""), "last_price": 0, "last_purchase": None, "total_qty": 0,
        })
        bucket["total_qty"] += p.get("quantity", 0)
        if bucket["last_purchase"] is None or p["date"] > bucket["last_purchase"]:
            bucket["last_purchase"] = p["date"]
            bucket["last_price"] = p.get("unit_price", 0)
    issues = await db.issues.find(tenant_scope(user, {"item_id": item_id}), {"_id": 0}).sort("date", -1).to_list(500)
    return {"item": item, "purchases": purchases, "suppliers": list(supplier_map.values()), "issues": issues}


# ----------------------------------------------------------------------------
# GRN
# ----------------------------------------------------------------------------
@api.post("/grn")
async def create_grn(payload: GRNCreate, user=Depends(get_current_user)):
    existing = await db.grns.find_one(tenant_scope(user, {
        "invoice_number": payload.invoice_number, "po_number": payload.po_number
    }))
    if existing:
        raise HTTPException(status_code=400, detail="Duplicate Entry: Invoice + PO already exists")
    supplier = await db.suppliers.find_one(tenant_scope(user, {"id": payload.supplier_id}), {"_id": 0})
    if not supplier:
        raise HTTPException(status_code=400, detail="Supplier not found")

    grn_id = new_id()
    grn_no = f"GRN-{datetime.now(timezone.utc).strftime('%Y%m')}-{int(datetime.now(timezone.utc).timestamp()) % 100000:05d}"
    total_value = 0.0
    line_records = []
    for line in payload.lines:
        if line.quantity <= 0:
            continue
        item = await db.items.find_one(tenant_scope(user, {"id": line.item_id}), {"_id": 0})
        if not item:
            continue
        new_stock = item.get("current_stock", 0) + line.quantity
        await db.items.update_one(
            tenant_scope(user, {"id": line.item_id}),
            {"$set": {"current_stock": new_stock, "last_purchase_price": line.unit_price, "last_purchase_date": now_utc()}},
        )
        purchase_doc = {
            "id": new_id(),
            "item_id": line.item_id,
            "item_name": item.get("item_name"),
            "supplier_id": payload.supplier_id,
            "supplier_name": supplier.get("name"),
            "quantity": line.quantity,
            "unit_price": line.unit_price,
            "total": line.quantity * line.unit_price,
            "po_number": payload.po_number,
            "invoice_number": payload.invoice_number,
            "grn_no": grn_no,
            "category": item.get("main_category"),
            "date": now_utc(),
        }
        stamp_tenant(user, purchase_doc)
        await db.purchases.insert_one(purchase_doc.copy())
        total_value += line.quantity * line.unit_price
        line_records.append({
            "item_id": line.item_id, "item_name": item.get("item_name"),
            "quantity": line.quantity, "unit_price": line.unit_price,
        })

    grn_doc = {
        "id": grn_id, "grn_no": grn_no,
        "supplier_id": payload.supplier_id, "supplier_name": supplier.get("name"),
        "invoice_number": payload.invoice_number, "po_number": payload.po_number,
        "remarks": payload.remarks, "total_value": total_value, "lines": line_records,
        "received_by": user.get("name"), "received_by_emp": user.get("employee_id"),
        "date": now_utc(),
    }
    stamp_tenant(user, grn_doc)
    await db.grns.insert_one(grn_doc.copy())
    grn_doc.pop("_id", None)
    return grn_doc


@api.get("/grn")
async def list_grns(user=Depends(get_current_user)):
    return await db.grns.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(1000)


@api.get("/purchases")
async def list_purchases(user=Depends(get_current_user)):
    return await db.purchases.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(2000)


# ----------------------------------------------------------------------------
# Issue Stock
# ----------------------------------------------------------------------------
@api.post("/issue")
async def issue_stock(payload: IssueCreate, user=Depends(get_current_user)):
    item = await db.items.find_one(tenant_scope(user, {"id": payload.item_id}), {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if payload.quantity <= 0:
        raise HTTPException(status_code=400, detail="Quantity must be positive")
    if item.get("current_stock", 0) < payload.quantity:
        raise HTTPException(status_code=400, detail="Insufficient stock")
    new_stock = item["current_stock"] - payload.quantity
    await db.items.update_one(tenant_scope(user, {"id": payload.item_id}), {"$set": {"current_stock": new_stock}})

    issue_doc = {
        "id": new_id(),
        "item_id": payload.item_id, "item_name": item.get("item_name"),
        "category": item.get("main_category"),
        "employee_id": payload.employee_id, "line": payload.line, "station": payload.station,
        "quantity": payload.quantity, "unit_price": item.get("last_purchase_price", 0),
        "total_value": payload.quantity * float(item.get("last_purchase_price", 0) or 0),
        "approved_by": payload.approved_by, "remarks": payload.remarks,
        "issued_by": user.get("name"), "issued_by_emp": user.get("employee_id"),
        "date": now_utc(),
    }
    stamp_tenant(user, issue_doc)
    await db.issues.insert_one(issue_doc.copy())
    issue_doc.pop("_id", None)
    return issue_doc


@api.get("/issues")
async def list_issues(user=Depends(get_current_user)):
    return await db.issues.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(2000)


# ----------------------------------------------------------------------------
# Module 2: Assets Register (Fixtures, Slings, Big Assets, Machines)
# ----------------------------------------------------------------------------
def asset_calibration_status(asset: Dict[str, Any]) -> Dict[str, Any]:
    if not asset.get("calibration_required"):
        return {"calibration_status": "Not Required", "days_remaining": None, "next_due_date": None}
    last = asset.get("last_calibration_date")
    freq = asset.get("calibration_frequency_days", 365)
    if not last:
        return {"calibration_status": "Overdue", "days_remaining": -999, "next_due_date": None}
    try:
        last_dt = datetime.fromisoformat(last.replace("Z", "+00:00")) if "T" in last else datetime.fromisoformat(last + "T00:00:00+00:00")
    except Exception:
        return {"calibration_status": "Overdue", "days_remaining": -999, "next_due_date": None}
    next_due = last_dt + timedelta(days=freq)
    days = (next_due - datetime.now(timezone.utc)).days
    if days < 0:
        st = "Overdue"
    elif days < 30:
        st = "Due Soon"
    else:
        st = "Valid"
    return {"calibration_status": st, "days_remaining": days, "next_due_date": next_due.isoformat()[:10]}


@api.get("/assets")
async def list_assets(user=Depends(get_current_user)):
    rows = await db.assets.find(tenant_scope(user), {"_id": 0}).to_list(2000)
    for a in rows:
        a.update(asset_calibration_status(a))
    return rows


@api.post("/assets")
async def create_asset(payload: AssetCreate, user=Depends(get_current_user)):
    if await db.assets.find_one(tenant_scope(user, {"asset_code": payload.asset_code})):
        raise HTTPException(status_code=400, detail="Asset code already exists")
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc()
    doc["status"] = "Active"
    stamp_tenant(user, doc)
    # QR encodes asset_code + tenant
    doc["qr_code"] = qr_png_base64(f"VOLVO|{doc['tenant_id']}|{payload.asset_code}|{payload.asset_type}")
    await db.assets.insert_one(doc.copy())
    doc.pop("_id", None)
    doc.update(asset_calibration_status(doc))
    return doc


@api.put("/assets/{asset_id}")
async def update_asset(asset_id: str, payload: AssetUpdate, user=Depends(get_current_user)):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    res = await db.assets.update_one(tenant_scope(user, {"id": asset_id}), {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Asset not found")
    doc = await db.assets.find_one(tenant_scope(user, {"id": asset_id}), {"_id": 0})
    doc.update(asset_calibration_status(doc))
    return doc


@api.delete("/assets/{asset_id}")
async def delete_asset(asset_id: str, user=Depends(get_current_user)):
    res = await db.assets.delete_one(tenant_scope(user, {"id": asset_id}))
    return {"deleted": res.deleted_count}


@api.get("/assets/{asset_id}")
async def get_asset(asset_id: str, user=Depends(get_current_user)):
    a = await db.assets.find_one(tenant_scope(user, {"id": asset_id}), {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Asset not found")
    a.update(asset_calibration_status(a))
    cals = await db.calibrations.find(tenant_scope(user, {"asset_id": asset_id}), {"_id": 0}).sort("calibration_date", -1).to_list(200)
    downtimes = await db.downtimes.find(tenant_scope(user, {"machine_id": asset_id}), {"_id": 0}).sort("start_time", -1).to_list(200)
    return {"asset": a, "calibrations": cals, "downtimes": downtimes}


# ----------------------------------------------------------------------------
# Module 4: Calibration Management
# ----------------------------------------------------------------------------
@api.get("/calibrations")
async def list_calibrations(user=Depends(get_current_user)):
    return await db.calibrations.find(tenant_scope(user), {"_id": 0}).sort("calibration_date", -1).to_list(2000)


@api.post("/calibrations")
async def create_calibration(payload: CalibrationRecord, user=Depends(get_current_user)):
    asset = await db.assets.find_one(tenant_scope(user, {"id": payload.asset_id}), {"_id": 0})
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["asset_code"] = asset.get("asset_code")
    doc["asset_name"] = asset.get("name")
    doc["created_at"] = now_utc()
    stamp_tenant(user, doc)
    if not doc.get("next_due_date"):
        try:
            base_dt = datetime.fromisoformat(payload.calibration_date + "T00:00:00+00:00")
            doc["next_due_date"] = (base_dt + timedelta(days=asset.get("calibration_frequency_days", 365))).isoformat()[:10]
        except Exception:
            pass
    await db.calibrations.insert_one(doc.copy())
    # update asset's last calibration
    await db.assets.update_one(
        tenant_scope(user, {"id": payload.asset_id}),
        {"$set": {"last_calibration_date": payload.calibration_date}}
    )
    doc.pop("_id", None)
    return doc


# ----------------------------------------------------------------------------
# Module 3: Monthly Audit
# ----------------------------------------------------------------------------
@api.get("/audits")
async def list_audits(user=Depends(get_current_user)):
    return await db.audits.find(tenant_scope(user), {"_id": 0}).sort("audit_date", -1).to_list(500)


@api.post("/audits")
async def create_audit(payload: AuditCreate, user=Depends(get_current_user)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["status"] = "In Progress"
    doc["created_at"] = now_utc()
    doc["items"] = []
    doc["total_items"] = 0
    doc["matched"] = 0
    doc["mismatched"] = 0
    stamp_tenant(user, doc)
    await db.audits.insert_one(doc.copy())
    doc.pop("_id", None)
    return doc


@api.post("/audits/{audit_id}/submit")
async def submit_audit(audit_id: str, payload: AuditSubmit, user=Depends(get_current_user)):
    audit = await db.audits.find_one(tenant_scope(user, {"id": audit_id}), {"_id": 0})
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found")
    items_data = []
    matched = 0
    mismatched = 0
    for c in payload.items:
        match = c.expected_qty == c.actual_qty
        items_data.append({
            "item_id": c.item_id, "expected_qty": c.expected_qty, "actual_qty": c.actual_qty,
            "variance": c.actual_qty - c.expected_qty, "matched": match,
            "photo_url": c.photo_url, "remarks": c.remarks,
        })
        if match:
            matched += 1
        else:
            mismatched += 1
    await db.audits.update_one(
        tenant_scope(user, {"id": audit_id}),
        {"$set": {
            "items": items_data, "status": "Completed",
            "total_items": len(items_data), "matched": matched, "mismatched": mismatched,
            "completed_at": now_utc(),
        }}
    )
    return await db.audits.find_one(tenant_scope(user, {"id": audit_id}), {"_id": 0})


@api.get("/audits/{audit_id}")
async def get_audit(audit_id: str, user=Depends(get_current_user)):
    a = await db.audits.find_one(tenant_scope(user, {"id": audit_id}), {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Audit not found")
    return a


# ----------------------------------------------------------------------------
# Module 5: Machine Downtime
# ----------------------------------------------------------------------------
@api.get("/downtimes")
async def list_downtimes(user=Depends(get_current_user)):
    return await db.downtimes.find(tenant_scope(user), {"_id": 0}).sort("start_time", -1).to_list(2000)


@api.post("/downtimes")
async def create_downtime(payload: DowntimeCreate, user=Depends(get_current_user)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc()
    doc["logged_by"] = user.get("name")
    stamp_tenant(user, doc)
    machine = await db.assets.find_one(tenant_scope(user, {"id": payload.machine_id}), {"_id": 0})
    doc["machine_name"] = (machine or {}).get("name", "Unknown")
    doc["machine_code"] = (machine or {}).get("asset_code", "")
    await db.downtimes.insert_one(doc.copy())
    doc.pop("_id", None)
    return doc


# ----------------------------------------------------------------------------
# Module 7: Training Matrix
# ----------------------------------------------------------------------------
@api.get("/trainings")
async def list_trainings(user=Depends(get_current_user)):
    return await db.trainings.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(2000)


@api.post("/trainings")
async def create_training(payload: TrainingCreate, user=Depends(get_current_user)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc()
    stamp_tenant(user, doc)
    # auto-status based on valid_until
    if doc.get("valid_until"):
        try:
            vu = datetime.fromisoformat(doc["valid_until"] + "T00:00:00+00:00")
            if vu < datetime.now(timezone.utc):
                doc["status"] = "Expired"
        except Exception:
            pass
    await db.trainings.insert_one(doc.copy())
    doc.pop("_id", None)
    return doc


@api.delete("/trainings/{tid}")
async def delete_training(tid: str, user=Depends(get_current_user)):
    res = await db.trainings.delete_one(tenant_scope(user, {"id": tid}))
    return {"deleted": res.deleted_count}


# ----------------------------------------------------------------------------
# Module 8: Document Management
# ----------------------------------------------------------------------------
@api.get("/documents")
async def list_documents(user=Depends(get_current_user)):
    return await db.documents.find(tenant_scope(user), {"_id": 0}).sort("created_at", -1).to_list(1000)


@api.post("/documents")
async def create_document(payload: DocumentCreate, user=Depends(get_current_user)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc()
    doc["uploaded_by"] = user.get("name")
    stamp_tenant(user, doc)
    await db.documents.insert_one(doc.copy())
    doc.pop("_id", None)
    return doc


@api.delete("/documents/{did}")
async def delete_document(did: str, user=Depends(get_current_user)):
    res = await db.documents.delete_one(tenant_scope(user, {"id": did}))
    return {"deleted": res.deleted_count}


# ----------------------------------------------------------------------------
# Notifications (in-app)
# ----------------------------------------------------------------------------
async def compute_alerts(user: Dict[str, Any]) -> List[Dict[str, Any]]:
    alerts = []
    # stock alerts
    items = await db.items.find(tenant_scope(user), {"_id": 0}).to_list(5000)
    for it in items:
        st = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
        if st in ("Critical", "Out"):
            alerts.append({
                "id": f"stock-{it['id']}",
                "type": "stock",
                "severity": "high" if st == "Out" else "medium",
                "title": f"{st}: {it['item_name']}",
                "message": f"Current {it['current_stock']} {it.get('unit','')} · Minimum {it['min_stock']}",
                "link": "/inventory",
            })
        elif st == "Low":
            alerts.append({
                "id": f"stock-{it['id']}",
                "type": "stock",
                "severity": "low",
                "title": f"Low: {it['item_name']}",
                "message": f"Current {it['current_stock']} {it.get('unit','')} · Minimum {it['min_stock']}",
                "link": "/inventory",
            })

    # calibration alerts
    assets = await db.assets.find(tenant_scope(user), {"_id": 0}).to_list(2000)
    for a in assets:
        st = asset_calibration_status(a)
        if st["calibration_status"] in ("Overdue", "Due Soon"):
            sev = "high" if st["calibration_status"] == "Overdue" else "medium"
            alerts.append({
                "id": f"cal-{a['id']}",
                "type": "calibration",
                "severity": sev,
                "title": f"{st['calibration_status']}: {a.get('name')}",
                "message": f"{a.get('asset_code')} · Next due {st['next_due_date'] or '—'}",
                "link": "/assets",
            })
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
    assets = await db.assets.find(scope, {"_id": 0}).to_list(2000)
    downtimes = await db.downtimes.find(scope, {"_id": 0}).to_list(2000)
    audits = await db.audits.find(scope, {"_id": 0}).to_list(500)

    total_inventory_value = 0.0
    by_category_value = {}
    low_stock = 0; critical_stock = 0; out_of_stock = 0
    for it in items:
        st = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
        val = it.get("current_stock", 0) * float(it.get("last_purchase_price", 0) or 0)
        total_inventory_value += val
        cat = it.get("main_category", "Other")
        by_category_value[cat] = by_category_value.get(cat, 0) + val
        if st == "Low": low_stock += 1
        elif st == "Critical": critical_stock += 1
        elif st == "Out": out_of_stock += 1

    total_purchase = 0.0
    purchase_by_category = {}; purchase_by_month: Dict[str, float] = {}; purchase_by_supplier: Dict[str, float] = {}
    for p in purchases:
        total_purchase += p.get("total", 0)
        cat = p.get("category", "Other")
        purchase_by_category[cat] = purchase_by_category.get(cat, 0) + p.get("total", 0)
        d = p.get("date", "")[:7]
        purchase_by_month[d] = purchase_by_month.get(d, 0) + p.get("total", 0)
        sn = p.get("supplier_name", "Unknown")
        purchase_by_supplier[sn] = purchase_by_supplier.get(sn, 0) + p.get("total", 0)

    consumption_by_line: Dict[str, float] = {}
    consumption_by_item: Dict[str, Dict[str, Any]] = {}
    for iss in issues:
        line = iss.get("line", "Unknown")
        consumption_by_line[line] = consumption_by_line.get(line, 0) + iss.get("total_value", 0)
        iname = iss.get("item_name", "Unknown")
        b = consumption_by_item.setdefault(iname, {"item_name": iname, "qty": 0, "value": 0})
        b["qty"] += iss.get("quantity", 0)
        b["value"] += iss.get("total_value", 0)
    top_items = sorted(consumption_by_item.values(), key=lambda x: x["value"], reverse=True)[:10]

    cm = datetime.now(timezone.utc).strftime("%Y-%m")
    current_month_spend = purchase_by_month.get(cm, 0)

    # asset metrics
    assets_active = len([a for a in assets if a.get("status", "Active") == "Active"])
    cal_overdue = 0; cal_due_soon = 0
    for a in assets:
        st = asset_calibration_status(a)
        if st["calibration_status"] == "Overdue": cal_overdue += 1
        elif st["calibration_status"] == "Due Soon": cal_due_soon += 1

    # downtime metrics per line
    downtime_by_line: Dict[str, Dict[str, float]] = {}
    total_downtime_min = 0
    for d in downtimes:
        line = d.get("line", "Unknown")
        b = downtime_by_line.setdefault(line, {"line": line, "minutes": 0, "incidents": 0, "cost": 0})
        b["minutes"] += d.get("downtime_minutes", 0)
        b["incidents"] += 1
        b["cost"] += d.get("cost_impact", 0)
        total_downtime_min += d.get("downtime_minutes", 0)

    # cost per machine (asset-wise)
    cost_by_machine: Dict[str, Dict[str, float]] = {}
    for iss in issues:
        line = iss.get("line", "Unknown")
        # treat each line as a "machine center"
        b = cost_by_machine.setdefault(line, {"line": line, "consumable_cost": 0, "downtime_cost": 0})
        b["consumable_cost"] += iss.get("total_value", 0)
    for d in downtimes:
        line = d.get("line", "Unknown")
        b = cost_by_machine.setdefault(line, {"line": line, "consumable_cost": 0, "downtime_cost": 0})
        b["downtime_cost"] += d.get("cost_impact", 0)
    cost_per_machine = [
        {**v, "total_cost": v["consumable_cost"] + v["downtime_cost"]} for v in cost_by_machine.values()
    ]

    return {
        "kpis": {
            "total_inventory_value": round(total_inventory_value, 2),
            "total_purchase": round(total_purchase, 2),
            "current_month_spend": round(current_month_spend, 2),
            "total_items": len(items),
            "low_stock": low_stock,
            "critical_stock": critical_stock,
            "out_of_stock": out_of_stock,
            "total_grns": len(set(p.get("grn_no", "") for p in purchases if p.get("grn_no"))),
            "total_issues": len(issues),
            "assets_active": assets_active,
            "cal_overdue": cal_overdue,
            "cal_due_soon": cal_due_soon,
            "total_downtime_hours": round(total_downtime_min / 60, 1),
            "audits_done": len([a for a in audits if a.get("status") == "Completed"]),
        },
        "by_category_value": [{"category": k, "value": round(v, 2)} for k, v in by_category_value.items()],
        "purchase_by_category": [{"category": k, "value": round(v, 2)} for k, v in purchase_by_category.items()],
        "purchase_by_month": [{"month": k, "value": round(v, 2)} for k, v in sorted(purchase_by_month.items())],
        "purchase_by_supplier": [{"supplier": k, "value": round(v, 2)} for k, v in sorted(purchase_by_supplier.items(), key=lambda x: x[1], reverse=True)[:10]],
        "consumption_by_line": [{"line": k, "value": round(v, 2)} for k, v in consumption_by_line.items()],
        "top_items": top_items,
        "downtime_by_line": list(downtime_by_line.values()),
        "cost_per_machine": cost_per_machine,
    }


# ----------------------------------------------------------------------------
# Exports
# ----------------------------------------------------------------------------
def _xlsx_response(wb: Workbook, filename: str) -> StreamingResponse:
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@api.get("/export/inventory")
async def export_inventory(user=Depends(get_current_user)):
    items = await db.items.find(tenant_scope(user), {"_id": 0}).to_list(5000)
    wb = Workbook()
    ws = wb.active
    ws.title = "Inventory"
    headers = ["Sl No", "Main Category", "Sub Category", "Item Name", "Description", "Unit", "Min Stock", "Max Stock", "Current Stock", "Stock Status", "Lead Time (days)", "Last Price (INR)", "Location", "Remarks"]
    ws.append(headers)
    for i, it in enumerate(items, 1):
        st = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
        ws.append([
            i, it.get("main_category"), it.get("sub_category"), it.get("item_name"),
            it.get("description"), it.get("unit"), it.get("min_stock"), it.get("max_stock"),
            it.get("current_stock"), st, it.get("lead_time_days"),
            it.get("last_purchase_price"), it.get("storage_location"), it.get("remarks"),
        ])
    return _xlsx_response(wb, "inventory.xlsx")


@api.get("/export/purchases")
async def export_purchases(user=Depends(get_current_user)):
    rows = await db.purchases.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(5000)
    wb = Workbook()
    ws = wb.active
    ws.title = "Purchases"
    ws.append(["Date", "GRN No", "PO No", "Invoice No", "Item", "Category", "Supplier", "Quantity", "Unit Price", "Total"])
    for r in rows:
        ws.append([
            r.get("date", "")[:10], r.get("grn_no"), r.get("po_number"), r.get("invoice_number"),
            r.get("item_name"), r.get("category"), r.get("supplier_name"),
            r.get("quantity"), r.get("unit_price"), r.get("total"),
        ])
    return _xlsx_response(wb, "purchases.xlsx")


@api.get("/export/issues")
async def export_issues(user=Depends(get_current_user)):
    rows = await db.issues.find(tenant_scope(user), {"_id": 0}).sort("date", -1).to_list(5000)
    wb = Workbook()
    ws = wb.active
    ws.title = "Issues"
    ws.append(["Date", "Item", "Category", "Employee", "Line", "Station", "Quantity", "Unit Price", "Total Value", "Approved By"])
    for r in rows:
        ws.append([
            r.get("date", "")[:10], r.get("item_name"), r.get("category"),
            r.get("employee_id"), r.get("line"), r.get("station"),
            r.get("quantity"), r.get("unit_price"), r.get("total_value"), r.get("approved_by"),
        ])
    return _xlsx_response(wb, "issues.xlsx")


@api.get("/export/assets")
async def export_assets(user=Depends(get_current_user)):
    rows = await db.assets.find(tenant_scope(user), {"_id": 0}).to_list(5000)
    wb = Workbook()
    ws = wb.active
    ws.title = "Assets"
    ws.append(["Asset Code", "Type", "Name", "Line", "Station", "Brand", "Model", "Serial No", "Purchase Value", "Last Calibration", "Next Due", "Calibration Status", "Status"])
    for a in rows:
        st = asset_calibration_status(a)
        ws.append([
            a.get("asset_code"), a.get("asset_type"), a.get("name"), a.get("line"), a.get("station"),
            a.get("brand"), a.get("model"), a.get("serial_number"), a.get("purchase_value"),
            a.get("last_calibration_date"), st.get("next_due_date"), st.get("calibration_status"),
            a.get("status", "Active"),
        ])
    return _xlsx_response(wb, "assets.xlsx")


# ----------------------------------------------------------------------------
# Seeding
# ----------------------------------------------------------------------------
DEFAULT_LINES = [
    {"name": "Excavator", "code": "EXC"},
    {"name": "Road Machinery", "code": "RM"},
    {"name": "Wheel Loader", "code": "WL"},
    {"name": "Pneumatic Tyres", "code": "PT"},
]
DEFAULT_STATIONS = [
    ("EXC-ST01", "EXC"), ("EXC-ST02", "EXC"), ("EXC-ST03", "EXC"),
    ("RM-ST01", "RM"), ("RM-ST02", "RM"),
    ("WL-ST01", "WL"), ("WL-ST02", "WL"),
    ("PT-ST01", "PT"),
]
DEFAULT_BRANDS = ["Atlas Copco", "Norbar", "Gedore", "Stanley", "Taparia", "Bosch", "Makita", "DeWalt", "SKF"]
DEFAULT_TOOL_TYPES = ["Torque Wrench", "Torque Gun", "Pneumatic Gun", "Electric Gun", "Impact Wrench"]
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


async def _ensure_tenant_id(collection: str, tid: str = DEFAULT_TENANT_ID):
    """Backfill tenant_id for legacy docs."""
    await db[collection].update_many({"tenant_id": {"$exists": False}}, {"$set": {"tenant_id": tid}})


async def seed_data():
    # tenant
    if not await db.tenants.find_one({"id": DEFAULT_TENANT_ID}):
        await db.tenants.insert_one({
            "id": DEFAULT_TENANT_ID, "name": "VOLVO", "code": "VOLVO",
            "description": "Default VOLVO plant", "created_at": now_utc(),
        })

    # Backfill tenant_id on legacy collections
    for c in ["users", "items", "suppliers", "lines", "stations", "brands", "tool_types",
              "categories", "purchases", "grns", "issues", "company_settings",
              "assets", "calibrations", "audits", "downtimes", "trainings", "documents"]:
        await _ensure_tenant_id(c)

    # super admin (cross-tenant)
    sup_emp = "SUPER001"
    if not await db.users.find_one({"employee_id": sup_emp}):
        await db.users.insert_one({
            "id": new_id(), "employee_id": sup_emp, "name": "Super Administrator",
            "department": "HQ", "designation": "Super Admin", "role": "SuperAdmin",
            "tenant_id": DEFAULT_TENANT_ID,
            "password_hash": hash_password("Super@123"),
            "created_at": now_utc(),
        })

    # admin
    admin_emp = os.environ.get("ADMIN_EMPLOYEE_ID", "ADMIN001").upper()
    admin_pwd = os.environ.get("ADMIN_PASSWORD", "Admin@123")
    admin_name = os.environ.get("ADMIN_NAME", "Administrator")
    existing = await db.users.find_one({"employee_id": admin_emp})
    if not existing:
        await db.users.insert_one({
            "id": new_id(), "employee_id": admin_emp, "name": admin_name,
            "department": "IT", "designation": "Administrator", "role": "Administrator",
            "tenant_id": DEFAULT_TENANT_ID,
            "password_hash": hash_password(admin_pwd),
            "created_at": now_utc(),
        })

    for emp_id, name, dept, design, role in DEFAULT_EMPLOYEES:
        if not await db.users.find_one({"employee_id": emp_id}):
            await db.users.insert_one({
                "id": new_id(), "employee_id": emp_id, "name": name,
                "department": dept, "designation": design, "role": role,
                "tenant_id": DEFAULT_TENANT_ID,
                "password_hash": hash_password("Volvo@123"),
                "created_at": now_utc(),
            })

    for line in DEFAULT_LINES:
        if not await db.lines.find_one({"code": line["code"], "tenant_id": DEFAULT_TENANT_ID}):
            await db.lines.insert_one({"id": new_id(), **line, "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})

    for code, parent in DEFAULT_STATIONS:
        if not await db.stations.find_one({"code": code, "tenant_id": DEFAULT_TENANT_ID}):
            await db.stations.insert_one({"id": new_id(), "name": code, "code": code, "parent": parent, "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})

    for b in DEFAULT_BRANDS:
        if not await db.brands.find_one({"name": b, "tenant_id": DEFAULT_TENANT_ID}):
            await db.brands.insert_one({"id": new_id(), "name": b, "code": "", "parent": "", "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})

    for t in DEFAULT_TOOL_TYPES:
        if not await db.tool_types.find_one({"name": t, "tenant_id": DEFAULT_TENANT_ID}):
            await db.tool_types.insert_one({"id": new_id(), "name": t, "code": "", "parent": "", "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})

    for main, sub in DEFAULT_CATEGORIES:
        if not await db.categories.find_one({"name": sub, "parent": main, "tenant_id": DEFAULT_TENANT_ID}):
            await db.categories.insert_one({"id": new_id(), "name": sub, "parent": main, "code": "", "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})

    for s in DEFAULT_SUPPLIERS:
        if not await db.suppliers.find_one({"name": s["name"], "tenant_id": DEFAULT_TENANT_ID}):
            await db.suppliers.insert_one({"id": new_id(), **s, "address": "", "gst": "", "tenant_id": DEFAULT_TENANT_ID, "created_at": now_utc()})

    if not await db.company_settings.find_one({"tenant_id": DEFAULT_TENANT_ID}):
        await db.company_settings.insert_one({
            "id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
            "company_name": "VOLVO", "currency": "INR", "financial_year": "April-March",
            "logo_url": "", "theme": "dark", "created_at": now_utc(),
        })

    # sample items
    if await db.items.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        sample_items = [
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
        for main, sub, name, desc, unit, min_s, max_s, cur, lt, price in sample_items:
            await db.items.insert_one({
                "id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                "main_category": main, "sub_category": sub, "item_name": name,
                "description": desc, "unit": unit, "min_stock": min_s, "max_stock": max_s,
                "current_stock": cur, "lead_time_days": lt, "storage_location": "Rack A",
                "remarks": "", "image_url": "",
                "last_purchase_price": price, "last_purchase_date": now_utc(), "created_at": now_utc(),
            })

    # sample purchases/issues
    if await db.purchases.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        items = await db.items.find({"tenant_id": DEFAULT_TENANT_ID}, {"_id": 0}).to_list(100)
        suppliers = await db.suppliers.find({"tenant_id": DEFAULT_TENANT_ID}, {"_id": 0}).to_list(20)
        if items and suppliers:
            import random
            from datetime import timedelta as _td
            now = datetime.now(timezone.utc)
            for i in range(40):
                it = random.choice(items); sup = random.choice(suppliers)
                qty = random.randint(5, 60)
                price = float(it.get("last_purchase_price", 100)) * random.uniform(0.9, 1.15)
                date = (now - _td(days=random.randint(0, 180))).isoformat()
                await db.purchases.insert_one({
                    "id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                    "item_id": it["id"], "item_name": it["item_name"],
                    "supplier_id": sup["id"], "supplier_name": sup["name"],
                    "quantity": qty, "unit_price": round(price, 2), "total": round(price * qty, 2),
                    "po_number": f"PO-{1000+i}", "invoice_number": f"INV-{2000+i}",
                    "grn_no": f"GRN-SEED-{i:04d}", "category": it["main_category"], "date": date,
                })
            lines = ["EXC", "RM", "WL", "PT"]
            for i in range(60):
                it = random.choice(items); qty = random.randint(1, 8)
                line = random.choice(lines)
                date = (now - _td(days=random.randint(0, 90))).isoformat()
                await db.issues.insert_one({
                    "id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                    "item_id": it["id"], "item_name": it["item_name"], "category": it["main_category"],
                    "employee_id": random.choice(["EMP001", "EMP002", "EMP003", "EMP004"]),
                    "line": line, "station": f"{line}-ST0{random.randint(1,3)}",
                    "quantity": qty, "unit_price": float(it.get("last_purchase_price", 100)),
                    "total_value": float(it.get("last_purchase_price", 100)) * qty,
                    "approved_by": "EMP004", "remarks": "Production",
                    "issued_by": "Store Keeper", "issued_by_emp": "EMP002", "date": date,
                })

    # sample assets
    if await db.assets.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        from datetime import timedelta as _td
        now = datetime.now(timezone.utc)
        sample_assets = [
            ("FIX-001", "Fixture", "Excavator Boom Welding Fixture", "EXC", "EXC-ST01", "Custom Built", True, 365, (now - _td(days=200)).isoformat()[:10], 450000, "2T SWL"),
            ("FIX-002", "Fixture", "RM Chassis Holding Fixture", "RM", "RM-ST01", "Custom Built", True, 365, (now - _td(days=400)).isoformat()[:10], 380000, ""),
            ("SLG-001", "Sling", "Polyester Webbing Sling 3T", "WL", "WL-ST01", "Stanley", True, 180, (now - _td(days=90)).isoformat()[:10], 12500, "3T SWL"),
            ("SLG-002", "Sling", "Wire Rope Sling 5T", "EXC", "EXC-ST02", "Crosby", True, 180, (now - _td(days=170)).isoformat()[:10], 28000, "5T SWL"),
            ("SLG-003", "Sling", "Chain Sling 10T", "WL", "WL-ST02", "Crosby", True, 180, (now - _td(days=200)).isoformat()[:10], 75000, "10T SWL"),
            ("MCH-001", "Machine", "CNC Lathe Mazak QT-200", "EXC", "EXC-ST01", "Mazak", True, 365, (now - _td(days=120)).isoformat()[:10], 5200000, ""),
            ("MCH-002", "Machine", "Robotic Welder Fanuc R-2000", "RM", "RM-ST02", "Fanuc", True, 180, (now - _td(days=60)).isoformat()[:10], 8500000, ""),
            ("MCH-003", "Machine", "Hydraulic Press 200T", "PT", "PT-ST01", "Schuler", True, 365, (now - _td(days=380)).isoformat()[:10], 6700000, "200T"),
            ("BIG-001", "Big Asset", "Overhead Crane 10T", "WL", "WL-ST01", "ABUS", True, 365, (now - _td(days=300)).isoformat()[:10], 1800000, "10T SWL"),
            ("BIG-002", "Big Asset", "Forklift 5T Diesel", "EXC", "", "Toyota", False, 0, "", 1200000, "5T"),
        ]
        for code, typ, name, line, station, brand, cal_req, freq, last_cal, value, swl in sample_assets:
            doc = {
                "id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                "asset_code": code, "asset_type": typ, "name": name, "description": name,
                "line": line, "station": station, "location": f"{line} Bay",
                "brand": brand, "model": "", "serial_number": f"SN-{code}",
                "purchase_date": (now - _td(days=600)).isoformat()[:10],
                "purchase_value": value, "supplier": "OEM Direct",
                "calibration_required": cal_req, "calibration_frequency_days": freq,
                "last_calibration_date": last_cal, "safe_working_load": swl,
                "remarks": "", "image_url": "",
                "status": "Active", "created_at": now_utc(),
            }
            doc["qr_code"] = qr_png_base64(f"VOLVO|{DEFAULT_TENANT_ID}|{code}|{typ}")
            await db.assets.insert_one(doc)

    # sample downtimes
    if await db.downtimes.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        import random
        from datetime import timedelta as _td
        assets = await db.assets.find({"tenant_id": DEFAULT_TENANT_ID, "asset_type": "Machine"}, {"_id": 0}).to_list(20)
        reasons = [
            ("Hydraulic leak", "Mechanical"), ("Sensor failure", "Electrical"),
            ("Tool breakage", "Tool"), ("Material shortage", "Material"),
            ("Operator changeover", "Operator"), ("Bearing failure", "Mechanical"),
            ("Controller error", "Electrical"),
        ]
        now = datetime.now(timezone.utc)
        for i in range(15):
            a = random.choice(assets) if assets else None
            if not a: break
            r, c = random.choice(reasons)
            mins = random.randint(15, 360)
            start = (now - _td(days=random.randint(0, 60), minutes=mins)).isoformat()
            end = (now - _td(days=random.randint(0, 60))).isoformat()
            await db.downtimes.insert_one({
                "id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                "machine_id": a["id"], "machine_name": a["name"], "machine_code": a["asset_code"],
                "line": a.get("line"), "start_time": start, "end_time": end,
                "reason": r, "category": c, "downtime_minutes": mins,
                "cost_impact": mins * random.uniform(80, 300), "fixed_by": "EMP003",
                "logged_by": "System Seed", "remarks": "Auto-seeded", "created_at": now_utc(),
            })

    # sample trainings
    if await db.trainings.count_documents({"tenant_id": DEFAULT_TENANT_ID}) == 0:
        import random
        from datetime import timedelta as _td
        emps = ["EMP001", "EMP002", "EMP003", "EMP004", "EMP005"]
        modules = [
            ("Industrial Safety Awareness", "Safety"),
            ("Lock-Out Tag-Out (LOTO)", "Safety"),
            ("ISO 9001:2015 Awareness", "Quality"),
            ("CNC Programming Basics", "Technical"),
            ("Forklift Operation", "Safety"),
            ("First Aid & CPR", "Safety"),
            ("Six Sigma Yellow Belt", "Quality"),
        ]
        now = datetime.now(timezone.utc)
        for emp in emps:
            for mod, cat in random.sample(modules, k=4):
                d = (now - _td(days=random.randint(30, 700))).isoformat()[:10]
                vu = (datetime.fromisoformat(d) + _td(days=365)).isoformat()[:10]
                await db.trainings.insert_one({
                    "id": new_id(), "tenant_id": DEFAULT_TENANT_ID,
                    "employee_id": emp, "training_name": mod, "category": cat,
                    "trainer": "External Faculty", "date": d, "valid_until": vu,
                    "score": round(random.uniform(70, 98), 1),
                    "status": "Expired" if datetime.fromisoformat(vu).replace(tzinfo=timezone.utc) < now else "Completed",
                    "certificate_url": "", "remarks": "", "created_at": now_utc(),
                })

    logger.info("Seed data ensured")


@app.on_event("startup")
async def startup():
    await db.users.create_index("employee_id", unique=True)
    await db.items.create_index([("tenant_id", 1), ("id", 1)])
    await db.assets.create_index([("tenant_id", 1), ("asset_code", 1)])
    await db.grns.create_index([("tenant_id", 1), ("invoice_number", 1), ("po_number", 1)], unique=True)
    await seed_data()
    logger.info("VOLVO Tool Crib API started")


@app.on_event("shutdown")
async def shutdown():
    client.close()


@api.get("/")
async def root():
    return {"app": "VOLVO Tool Crib", "status": "ok", "version": "1.1"}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=".*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)
