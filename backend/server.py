"""
VOLVO Tool Crib, Asset Management & Cost Management System
Backend - FastAPI + MongoDB
"""

from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import uuid
import logging
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any

import bcrypt
import jwt
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, ConfigDict

# ----------------------------------------------------------------------------
# Config
# ----------------------------------------------------------------------------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = 60 * 8  # 8h shift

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


def create_access_token(user_id: str, employee_id: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "employee_id": employee_id,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_MINUTES),
        "type": "access",
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def strip_mongo_id(doc: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if doc is None:
        return None
    doc.pop("_id", None)
    return doc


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
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


def require_roles(*roles: str):
    async def checker(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        if roles and user.get("role") not in roles and user.get("role") != "Administrator":
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return user
    return checker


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


class ItemCreate(BaseModel):
    main_category: str  # Consumables, Safety, Small Tools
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
    employee_id: str  # who receives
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
    parent: Optional[str] = ""  # for stations -> line code


class CompanySettingsUpdate(BaseModel):
    company_name: Optional[str] = None
    currency: Optional[str] = None
    financial_year: Optional[str] = None
    logo_url: Optional[str] = None
    theme: Optional[str] = None


# ----------------------------------------------------------------------------
# Stock status helper
# ----------------------------------------------------------------------------
def stock_status(current: int, minimum: int) -> str:
    if current <= 0:
        return "Out"
    if current < minimum:
        return "Critical"
    if current < minimum * 1.5:
        return "Low"
    return "Healthy"


# ----------------------------------------------------------------------------
# Auth endpoints
# ----------------------------------------------------------------------------
@api.post("/auth/login")
async def login(payload: LoginPayload, response: Response):
    emp_id = payload.employee_id.strip().upper()
    user = await db.users.find_one({"employee_id": emp_id}, {"_id": 0})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid Employee ID or Password")
    token = create_access_token(user["id"], user["employee_id"], user["role"])
    response.set_cookie(
        key="access_token",
        value=token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=ACCESS_TOKEN_MINUTES * 60,
        path="/",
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
async def create_user(payload: UserCreate, _admin=Depends(require_roles("Administrator"))):
    emp_id = payload.employee_id.strip().upper()
    exists = await db.users.find_one({"employee_id": emp_id})
    if exists:
        raise HTTPException(status_code=400, detail="Employee ID already exists")
    user = {
        "id": new_id(),
        "employee_id": emp_id,
        "name": payload.name,
        "department": payload.department,
        "designation": payload.designation,
        "role": payload.role,
        "password_hash": hash_password(payload.password),
        "created_at": now_utc(),
    }
    await db.users.insert_one(user)
    user.pop("password_hash", None)
    user.pop("_id", None)
    return user


@api.get("/auth/users")
async def list_users(_user=Depends(get_current_user)):
    users = await db.users.find({}, {"_id": 0, "password_hash": 0}).to_list(2000)
    return users


# ----------------------------------------------------------------------------
# Master Data - generic CRUD pattern
# ----------------------------------------------------------------------------
async def _generic_list(collection: str):
    return await db[collection].find({}, {"_id": 0}).to_list(2000)


async def _generic_create(collection: str, doc: Dict[str, Any]):
    doc["id"] = new_id()
    doc["created_at"] = now_utc()
    await db[collection].insert_one(doc)
    doc.pop("_id", None)
    return doc


async def _generic_delete(collection: str, item_id: str):
    res = await db[collection].delete_one({"id": item_id})
    return {"deleted": res.deleted_count}


# Suppliers
@api.get("/suppliers")
async def list_suppliers(_=Depends(get_current_user)):
    return await _generic_list("suppliers")


@api.post("/suppliers")
async def create_supplier(payload: SupplierCreate, _=Depends(get_current_user)):
    return await _generic_create("suppliers", payload.model_dump())


@api.delete("/suppliers/{sid}")
async def delete_supplier(sid: str, _=Depends(get_current_user)):
    return await _generic_delete("suppliers", sid)


# Lines
@api.get("/lines")
async def list_lines(_=Depends(get_current_user)):
    return await _generic_list("lines")


@api.post("/lines")
async def create_line(payload: GenericName, _=Depends(get_current_user)):
    return await _generic_create("lines", payload.model_dump())


@api.delete("/lines/{lid}")
async def delete_line(lid: str, _=Depends(get_current_user)):
    return await _generic_delete("lines", lid)


# Stations
@api.get("/stations")
async def list_stations(_=Depends(get_current_user)):
    return await _generic_list("stations")


@api.post("/stations")
async def create_station(payload: GenericName, _=Depends(get_current_user)):
    return await _generic_create("stations", payload.model_dump())


@api.delete("/stations/{sid}")
async def delete_station(sid: str, _=Depends(get_current_user)):
    return await _generic_delete("stations", sid)


# Brands
@api.get("/brands")
async def list_brands(_=Depends(get_current_user)):
    return await _generic_list("brands")


@api.post("/brands")
async def create_brand(payload: GenericName, _=Depends(get_current_user)):
    return await _generic_create("brands", payload.model_dump())


@api.delete("/brands/{bid}")
async def delete_brand(bid: str, _=Depends(get_current_user)):
    return await _generic_delete("brands", bid)


# Tool Types
@api.get("/tool-types")
async def list_tool_types(_=Depends(get_current_user)):
    return await _generic_list("tool_types")


@api.post("/tool-types")
async def create_tool_type(payload: GenericName, _=Depends(get_current_user)):
    return await _generic_create("tool_types", payload.model_dump())


@api.delete("/tool-types/{tid}")
async def delete_tool_type(tid: str, _=Depends(get_current_user)):
    return await _generic_delete("tool_types", tid)


# Categories (main+sub categorization for inventory)
@api.get("/categories")
async def list_categories(_=Depends(get_current_user)):
    return await _generic_list("categories")


@api.post("/categories")
async def create_category(payload: GenericName, _=Depends(get_current_user)):
    return await _generic_create("categories", payload.model_dump())


@api.delete("/categories/{cid}")
async def delete_category(cid: str, _=Depends(get_current_user)):
    return await _generic_delete("categories", cid)


# Company settings (single doc)
@api.get("/company")
async def get_company(_=Depends(get_current_user)):
    doc = await db.company_settings.find_one({"id": "company"}, {"_id": 0})
    if not doc:
        doc = {
            "id": "company",
            "company_name": "VOLVO",
            "currency": "INR",
            "financial_year": "April-March",
            "logo_url": "",
            "theme": "dark",
        }
        await db.company_settings.insert_one(doc.copy())
    return doc


@api.put("/company")
async def update_company(payload: CompanySettingsUpdate, _=Depends(get_current_user)):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if updates:
        await db.company_settings.update_one({"id": "company"}, {"$set": updates}, upsert=True)
    return await get_company(_)


# ----------------------------------------------------------------------------
# Inventory
# ----------------------------------------------------------------------------
@api.get("/items")
async def list_items(_=Depends(get_current_user)):
    items = await db.items.find({}, {"_id": 0}).to_list(5000)
    for it in items:
        it["stock_status"] = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
    return items


@api.post("/items")
async def create_item(payload: ItemCreate, _=Depends(get_current_user)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc()
    doc["last_purchase_price"] = 0.0
    doc["last_purchase_date"] = None
    await db.items.insert_one(doc.copy())
    doc.pop("_id", None)
    doc["stock_status"] = stock_status(doc["current_stock"], doc["min_stock"])
    return doc


@api.put("/items/{item_id}")
async def update_item(item_id: str, payload: ItemUpdate, _=Depends(get_current_user)):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    res = await db.items.update_one({"id": item_id}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Item not found")
    doc = await db.items.find_one({"id": item_id}, {"_id": 0})
    doc["stock_status"] = stock_status(doc.get("current_stock", 0), doc.get("min_stock", 0))
    return doc


@api.delete("/items/{item_id}")
async def delete_item(item_id: str, _=Depends(get_current_user)):
    res = await db.items.delete_one({"id": item_id})
    return {"deleted": res.deleted_count}


@api.get("/items/{item_id}/details")
async def item_details(item_id: str, _=Depends(get_current_user)):
    item = await db.items.find_one({"id": item_id}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    item["stock_status"] = stock_status(item.get("current_stock", 0), item.get("min_stock", 0))
    # purchase history (with supplier name)
    purchases = await db.purchases.find({"item_id": item_id}, {"_id": 0}).sort("date", -1).to_list(500)
    suppliers = {s["id"]: s for s in await db.suppliers.find({}, {"_id": 0}).to_list(2000)}
    # supplier aggregate
    supplier_map: Dict[str, Dict[str, Any]] = {}
    for p in purchases:
        sid = p.get("supplier_id")
        s = suppliers.get(sid, {})
        p["supplier_name"] = s.get("name", "Unknown")
        bucket = supplier_map.setdefault(sid, {
            "supplier_id": sid,
            "supplier_name": s.get("name", "Unknown"),
            "contact_person": s.get("contact_person", ""),
            "mobile": s.get("mobile", ""),
            "email": s.get("email", ""),
            "last_price": 0,
            "last_purchase": None,
            "total_qty": 0,
        })
        bucket["total_qty"] += p.get("quantity", 0)
        if bucket["last_purchase"] is None or p["date"] > bucket["last_purchase"]:
            bucket["last_purchase"] = p["date"]
            bucket["last_price"] = p.get("unit_price", 0)

    issues = await db.issues.find({"item_id": item_id}, {"_id": 0}).sort("date", -1).to_list(500)
    return {
        "item": item,
        "purchases": purchases,
        "suppliers": list(supplier_map.values()),
        "issues": issues,
    }


# ----------------------------------------------------------------------------
# GRN (Update Stock)
# ----------------------------------------------------------------------------
@api.post("/grn")
async def create_grn(payload: GRNCreate, user=Depends(get_current_user)):
    # uniqueness: invoice_number + po_number
    existing = await db.grns.find_one(
        {"invoice_number": payload.invoice_number, "po_number": payload.po_number}
    )
    if existing:
        raise HTTPException(status_code=400, detail="Duplicate Entry: Invoice + PO already exists")

    supplier = await db.suppliers.find_one({"id": payload.supplier_id}, {"_id": 0})
    if not supplier:
        raise HTTPException(status_code=400, detail="Supplier not found")

    grn_id = new_id()
    grn_no = f"GRN-{datetime.now(timezone.utc).strftime('%Y%m')}-{int(datetime.now(timezone.utc).timestamp()) % 100000:05d}"
    total_value = 0.0
    line_records = []
    for line in payload.lines:
        if line.quantity <= 0:
            continue
        item = await db.items.find_one({"id": line.item_id}, {"_id": 0})
        if not item:
            continue
        new_stock = item.get("current_stock", 0) + line.quantity
        await db.items.update_one(
            {"id": line.item_id},
            {"$set": {
                "current_stock": new_stock,
                "last_purchase_price": line.unit_price,
                "last_purchase_date": now_utc(),
            }},
        )
        # purchase history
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
        await db.purchases.insert_one(purchase_doc.copy())
        purchase_doc.pop("_id", None)
        total_value += purchase_doc["total"]
        line_records.append({
            "item_id": line.item_id,
            "item_name": item.get("item_name"),
            "quantity": line.quantity,
            "unit_price": line.unit_price,
        })

    grn_doc = {
        "id": grn_id,
        "grn_no": grn_no,
        "supplier_id": payload.supplier_id,
        "supplier_name": supplier.get("name"),
        "invoice_number": payload.invoice_number,
        "po_number": payload.po_number,
        "remarks": payload.remarks,
        "total_value": total_value,
        "lines": line_records,
        "received_by": user.get("name"),
        "received_by_emp": user.get("employee_id"),
        "date": now_utc(),
    }
    await db.grns.insert_one(grn_doc.copy())
    grn_doc.pop("_id", None)
    return grn_doc


@api.get("/grn")
async def list_grns(_=Depends(get_current_user)):
    return await db.grns.find({}, {"_id": 0}).sort("date", -1).to_list(1000)


@api.get("/purchases")
async def list_purchases(_=Depends(get_current_user)):
    return await db.purchases.find({}, {"_id": 0}).sort("date", -1).to_list(2000)


# ----------------------------------------------------------------------------
# Issue Stock
# ----------------------------------------------------------------------------
@api.post("/issue")
async def issue_stock(payload: IssueCreate, user=Depends(get_current_user)):
    item = await db.items.find_one({"id": payload.item_id}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if payload.quantity <= 0:
        raise HTTPException(status_code=400, detail="Quantity must be positive")
    if item.get("current_stock", 0) < payload.quantity:
        raise HTTPException(status_code=400, detail="Insufficient stock")

    new_stock = item["current_stock"] - payload.quantity
    await db.items.update_one({"id": payload.item_id}, {"$set": {"current_stock": new_stock}})

    issue_doc = {
        "id": new_id(),
        "item_id": payload.item_id,
        "item_name": item.get("item_name"),
        "category": item.get("main_category"),
        "employee_id": payload.employee_id,
        "line": payload.line,
        "station": payload.station,
        "quantity": payload.quantity,
        "unit_price": item.get("last_purchase_price", 0),
        "total_value": payload.quantity * float(item.get("last_purchase_price", 0) or 0),
        "approved_by": payload.approved_by,
        "remarks": payload.remarks,
        "issued_by": user.get("name"),
        "issued_by_emp": user.get("employee_id"),
        "date": now_utc(),
    }
    await db.issues.insert_one(issue_doc.copy())
    issue_doc.pop("_id", None)
    return issue_doc


@api.get("/issues")
async def list_issues(_=Depends(get_current_user)):
    return await db.issues.find({}, {"_id": 0}).sort("date", -1).to_list(2000)


# ----------------------------------------------------------------------------
# Expense Dashboard
# ----------------------------------------------------------------------------
@api.get("/dashboard")
async def dashboard(_=Depends(get_current_user)):
    items = await db.items.find({}, {"_id": 0}).to_list(5000)
    purchases = await db.purchases.find({}, {"_id": 0}).to_list(5000)
    issues = await db.issues.find({}, {"_id": 0}).to_list(5000)

    total_inventory_value = 0.0
    by_category_value = {}
    low_stock = 0
    critical_stock = 0
    out_of_stock = 0
    for it in items:
        st = stock_status(it.get("current_stock", 0), it.get("min_stock", 0))
        val = it.get("current_stock", 0) * float(it.get("last_purchase_price", 0) or 0)
        total_inventory_value += val
        cat = it.get("main_category", "Other")
        by_category_value[cat] = by_category_value.get(cat, 0) + val
        if st == "Low":
            low_stock += 1
        elif st == "Critical":
            critical_stock += 1
        elif st == "Out":
            out_of_stock += 1

    # purchase expenses by category & by month
    total_purchase = 0.0
    purchase_by_category = {}
    purchase_by_month: Dict[str, float] = {}
    purchase_by_supplier: Dict[str, float] = {}
    for p in purchases:
        total_purchase += p.get("total", 0)
        cat = p.get("category", "Other")
        purchase_by_category[cat] = purchase_by_category.get(cat, 0) + p.get("total", 0)
        date = p.get("date", "")[:7]  # YYYY-MM
        purchase_by_month[date] = purchase_by_month.get(date, 0) + p.get("total", 0)
        sname = p.get("supplier_name", "Unknown")
        purchase_by_supplier[sname] = purchase_by_supplier.get(sname, 0) + p.get("total", 0)

    # issue consumption by line
    consumption_by_line: Dict[str, float] = {}
    consumption_by_item: Dict[str, Dict[str, Any]] = {}
    for iss in issues:
        line = iss.get("line", "Unknown")
        consumption_by_line[line] = consumption_by_line.get(line, 0) + iss.get("total_value", 0)
        iname = iss.get("item_name", "Unknown")
        bucket = consumption_by_item.setdefault(iname, {"item_name": iname, "qty": 0, "value": 0})
        bucket["qty"] += iss.get("quantity", 0)
        bucket["value"] += iss.get("total_value", 0)

    top_items = sorted(consumption_by_item.values(), key=lambda x: x["value"], reverse=True)[:10]

    # current month
    cm = datetime.now(timezone.utc).strftime("%Y-%m")
    current_month_spend = purchase_by_month.get(cm, 0)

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
        },
        "by_category_value": [{"category": k, "value": round(v, 2)} for k, v in by_category_value.items()],
        "purchase_by_category": [{"category": k, "value": round(v, 2)} for k, v in purchase_by_category.items()],
        "purchase_by_month": [{"month": k, "value": round(v, 2)} for k, v in sorted(purchase_by_month.items())],
        "purchase_by_supplier": [{"supplier": k, "value": round(v, 2)} for k, v in sorted(purchase_by_supplier.items(), key=lambda x: x[1], reverse=True)[:10]],
        "consumption_by_line": [{"line": k, "value": round(v, 2)} for k, v in consumption_by_line.items()],
        "top_items": top_items,
    }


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
    ("Consumables", "Grinding Wheels"),
    ("Consumables", "Cutting Discs"),
    ("Consumables", "Drill Bits"),
    ("Consumables", "Lubricants"),
    ("Safety", "Safety Gloves"),
    ("Safety", "Safety Shoes"),
    ("Safety", "Helmets"),
    ("Safety", "Goggles"),
    ("Small Tools", "Socket"),
    ("Small Tools", "Ring Spanner"),
    ("Small Tools", "Allen Key"),
    ("Small Tools", "Hammer"),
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


async def seed_data():
    # admin
    admin_emp = os.environ.get("ADMIN_EMPLOYEE_ID", "ADMIN001").upper()
    admin_pwd = os.environ.get("ADMIN_PASSWORD", "Admin@123")
    admin_name = os.environ.get("ADMIN_NAME", "Administrator")
    existing = await db.users.find_one({"employee_id": admin_emp})
    if not existing:
        await db.users.insert_one({
            "id": new_id(),
            "employee_id": admin_emp,
            "name": admin_name,
            "department": "IT",
            "designation": "Administrator",
            "role": "Administrator",
            "password_hash": hash_password(admin_pwd),
            "created_at": now_utc(),
        })
        logger.info("Seeded admin user")
    else:
        if not verify_password(admin_pwd, existing["password_hash"]):
            await db.users.update_one(
                {"employee_id": admin_emp},
                {"$set": {"password_hash": hash_password(admin_pwd)}}
            )
            logger.info("Updated admin password")

    # default employees (with default password = employee_id lower)
    for emp_id, name, dept, design, role in DEFAULT_EMPLOYEES:
        if not await db.users.find_one({"employee_id": emp_id}):
            await db.users.insert_one({
                "id": new_id(),
                "employee_id": emp_id,
                "name": name,
                "department": dept,
                "designation": design,
                "role": role,
                "password_hash": hash_password("Volvo@123"),
                "created_at": now_utc(),
            })

    # lines
    for line in DEFAULT_LINES:
        if not await db.lines.find_one({"code": line["code"]}):
            await db.lines.insert_one({"id": new_id(), **line, "created_at": now_utc()})

    # stations
    for code, parent in DEFAULT_STATIONS:
        if not await db.stations.find_one({"code": code}):
            await db.stations.insert_one({"id": new_id(), "name": code, "code": code, "parent": parent, "created_at": now_utc()})

    # brands
    for b in DEFAULT_BRANDS:
        if not await db.brands.find_one({"name": b}):
            await db.brands.insert_one({"id": new_id(), "name": b, "code": "", "parent": "", "created_at": now_utc()})

    # tool types
    for t in DEFAULT_TOOL_TYPES:
        if not await db.tool_types.find_one({"name": t}):
            await db.tool_types.insert_one({"id": new_id(), "name": t, "code": "", "parent": "", "created_at": now_utc()})

    # categories
    for main, sub in DEFAULT_CATEGORIES:
        if not await db.categories.find_one({"name": sub, "parent": main}):
            await db.categories.insert_one({"id": new_id(), "name": sub, "parent": main, "code": "", "created_at": now_utc()})

    # suppliers
    for s in DEFAULT_SUPPLIERS:
        if not await db.suppliers.find_one({"name": s["name"]}):
            await db.suppliers.insert_one({"id": new_id(), **s, "address": "", "gst": "", "created_at": now_utc()})

    # company settings
    if not await db.company_settings.find_one({"id": "company"}):
        await db.company_settings.insert_one({
            "id": "company",
            "company_name": "VOLVO",
            "currency": "INR",
            "financial_year": "April-March",
            "logo_url": "",
            "theme": "dark",
            "created_at": now_utc(),
        })

    # sample items if none exist
    if await db.items.count_documents({}) == 0:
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
                "id": new_id(),
                "main_category": main,
                "sub_category": sub,
                "item_name": name,
                "description": desc,
                "unit": unit,
                "min_stock": min_s,
                "max_stock": max_s,
                "current_stock": cur,
                "lead_time_days": lt,
                "storage_location": "Rack A",
                "remarks": "",
                "image_url": "",
                "last_purchase_price": price,
                "last_purchase_date": now_utc(),
                "created_at": now_utc(),
            })
        logger.info("Seeded sample items")

    # sample purchases to populate dashboard
    if await db.purchases.count_documents({}) == 0:
        items = await db.items.find({}, {"_id": 0}).to_list(100)
        suppliers = await db.suppliers.find({}, {"_id": 0}).to_list(20)
        if items and suppliers:
            import random
            from datetime import timedelta as _td
            now = datetime.now(timezone.utc)
            for i in range(40):
                it = random.choice(items)
                sup = random.choice(suppliers)
                qty = random.randint(5, 60)
                price = float(it.get("last_purchase_price", 100)) * random.uniform(0.9, 1.15)
                date = (now - _td(days=random.randint(0, 180))).isoformat()
                await db.purchases.insert_one({
                    "id": new_id(),
                    "item_id": it["id"],
                    "item_name": it["item_name"],
                    "supplier_id": sup["id"],
                    "supplier_name": sup["name"],
                    "quantity": qty,
                    "unit_price": round(price, 2),
                    "total": round(price * qty, 2),
                    "po_number": f"PO-{1000+i}",
                    "invoice_number": f"INV-{2000+i}",
                    "grn_no": f"GRN-SEED-{i:04d}",
                    "category": it["main_category"],
                    "date": date,
                })

            # sample issues
            lines = ["EXC", "RM", "WL", "PT"]
            for i in range(60):
                it = random.choice(items)
                qty = random.randint(1, 8)
                line = random.choice(lines)
                date = (now - _td(days=random.randint(0, 90))).isoformat()
                await db.issues.insert_one({
                    "id": new_id(),
                    "item_id": it["id"],
                    "item_name": it["item_name"],
                    "category": it["main_category"],
                    "employee_id": random.choice(["EMP001", "EMP002", "EMP003", "EMP004"]),
                    "line": line,
                    "station": f"{line}-ST0{random.randint(1,3)}",
                    "quantity": qty,
                    "unit_price": float(it.get("last_purchase_price", 100)),
                    "total_value": float(it.get("last_purchase_price", 100)) * qty,
                    "approved_by": "EMP004",
                    "remarks": "Production",
                    "issued_by": "Store Keeper",
                    "issued_by_emp": "EMP002",
                    "date": date,
                })
            logger.info("Seeded sample purchases & issues")


@app.on_event("startup")
async def startup():
    await db.users.create_index("employee_id", unique=True)
    await db.items.create_index("id", unique=True)
    await db.grns.create_index([("invoice_number", 1), ("po_number", 1)], unique=True)
    await seed_data()
    logger.info("VOLVO Tool Crib API started")


@app.on_event("shutdown")
async def shutdown():
    client.close()


@api.get("/")
async def root():
    return {"app": "VOLVO Tool Crib", "status": "ok"}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=".*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
