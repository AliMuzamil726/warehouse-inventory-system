import csv
import hashlib
import hmac
import io
import os
import re
import secrets
import sqlite3
from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional

import jwt
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, field_validator

DB = os.environ.get(
    "DATABASE_PATH",
    os.path.join(os.path.dirname(__file__), "warehouse.db"),
)
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-only-change-me-warehouse-secret")
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = int(os.environ.get("JWT_EXPIRY_HOURS", "24"))

app = FastAPI(title="Warehouse Inventory System API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
bearer_scheme = HTTPBearer(auto_error=False)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^\+?[0-9][0-9\s\-()]{6,19}$")


def db():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c


def rows(cur):
    return [dict(r) for r in cur.fetchall()]


# ---------------------------------------------------------------------------
# Authentication helpers
# ---------------------------------------------------------------------------
def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), 260_000
    ).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, expected = stored.split("$", 1)
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt), 260_000
        ).hex()
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, expected)


def create_access_token(user) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user["username"],
        "user_id": user["id"],
        "role": user["role"],
        "iat": now,
        "exp": now + timedelta(hours=JWT_EXPIRY_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(401, "Authentication required")
    try:
        payload = jwt.decode(
            credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM]
        )
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired token")
    c = db()
    user = c.execute(
        "SELECT id, username, role FROM users WHERE id=?",
        (payload.get("user_id"),),
    ).fetchone()
    c.close()
    if not user:
        raise HTTPException(401, "Invalid or expired token")
    return dict(user)


AUTH = [Depends(get_current_user)]


def init():
    c = db()
    c.executescript(
        """
    CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT DEFAULT (date('now')));
    CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
      contact_person TEXT, phone TEXT, email TEXT, city TEXT);
    CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL, category TEXT, supplier_id INTEGER REFERENCES suppliers(id), unit TEXT DEFAULT 'pcs',
      cost_price REAL DEFAULT 0, sale_price REAL DEFAULT 0, quantity INTEGER DEFAULT 0, reorder_level INTEGER DEFAULT 10);
    CREATE TABLE IF NOT EXISTS transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id), type TEXT NOT NULL CHECK(type IN ('in','out')),
      quantity INTEGER NOT NULL, reference TEXT, note TEXT, created_at TEXT DEFAULT (date('now')));
    """
    )
    if not c.execute(
        "SELECT id FROM users WHERE username=?", ("admin",)
    ).fetchone():
        c.execute(
            "INSERT INTO users(username, password_hash, role) VALUES(?,?,?)",
            ("admin", hash_password("admin123"), "admin"),
        )
    if c.execute("SELECT COUNT(*) FROM suppliers").fetchone()[0] == 0:
        suppliers = [("Punjab Traders", "Imran Sheikh", "0300-5551234", "sales@punjabtraders.example.com", "Lahore"),
          ("Karachi Wholesale Co.", "Nadia Farooq", "0321-5559876", "orders@kwholesale.example.com", "Karachi"),
          ("Multan Agro Supplies", "Shahid Mehmood", "0333-5554321", "info@multanagro.example.com", "Multan"),
          ("Islamabad Office Mart", "Sara Ali", "0345-5558765", "hello@isbomart.example.com", "Islamabad"),
          ("Faisalabad Textile Hub", "Omar Farooq", "0301-5553456", "sales@fthub.example.com", "Faisalabad")]
        c.executemany("INSERT INTO suppliers(name,contact_person,phone,email,city) VALUES(?,?,?,?,?)", suppliers)
        # sku,name,category,supplier,unit,cost,sale,qty,reorder
        products = [("ELC-001", "LED Bulb 12W", "Electronics", 1, "pcs", 280, 450, 340, 50),
          ("ELC-002", "Extension Board 4-Socket", "Electronics", 1, "pcs", 950, 1450, 85, 20),
          ("ELC-003", "USB-C Charging Cable", "Electronics", 2, "pcs", 350, 650, 18, 40),
          ("GRO-001", "Basmati Rice 5kg", "Grocery", 2, "bags", 1450, 1850, 120, 30),
          ("GRO-002", "Cooking Oil 5L", "Grocery", 2, "cans", 2100, 2550, 64, 25),
          ("GRO-003", "Sugar 1kg", "Grocery", 3, "packs", 135, 175, 8, 60),
          ("AGR-001", "Urea Fertilizer 50kg", "Agriculture", 3, "bags", 4200, 4850, 95, 20),
          ("AGR-002", "Wheat Seed 10kg", "Agriculture", 3, "bags", 2600, 3200, 42, 15),
          ("OFF-001", "A4 Paper Ream", "Office", 4, "reams", 1050, 1350, 210, 40),
          ("OFF-002", "Ballpoint Pens (Box of 50)", "Office", 4, "boxes", 620, 850, 12, 20),
          ("TEX-001", "Cotton Fabric Roll", "Textile", 5, "rolls", 7800, 9800, 27, 10),
          ("TEX-002", "Polyester Thread Cone", "Textile", 5, "pcs", 420, 600, 5, 30),
          ("HHD-001", "Detergent Powder 2kg", "Household", 1, "packs", 780, 1050, 150, 35),
          ("HHD-002", "Floor Cleaner 1L", "Household", 1, "bottles", 390, 580, 73, 25)]
        c.executemany("""INSERT INTO products(sku,name,category,supplier_id,unit,cost_price,sale_price,quantity,reorder_level)
          VALUES(?,?,?,?,?,?,?,?,?)""", products)
        today = date.today()
        # product, type, qty, ref, note, days_ago  (seed history only; quantities above are current)
        txns = [(1, "in", 200, "PO-1041", "Supplier delivery", 6), (4, "out", 35, "INV-2210", "Retail order dispatch", 5),
          (7, "in", 50, "PO-1044", "Fertilizer restock", 4), (3, "out", 60, "INV-2225", "Online store order", 3),
          (9, "in", 100, "PO-1050", "Office supplies restock", 2), (6, "out", 90, "INV-2231", "Wholesale dispatch", 2),
          (12, "out", 25, "INV-2238", "Tailoring unit order", 1), (13, "in", 80, "PO-1055", "Supplier delivery", 1),
          (5, "out", 20, "INV-2242", "Retail order dispatch", 0), (2, "in", 40, "PO-1058", "Supplier delivery", 0)]
        for pid, typ, qty, ref, note, ago in txns:
            c.execute("INSERT INTO transactions(product_id,type,quantity,reference,note,created_at) VALUES(?,?,?,?,?,?)",
                      (pid, typ, qty, ref, note, (today - timedelta(days=ago)).isoformat()))
    c.commit()
    c.close()


init()


# ---------------------------------------------------------------------------
# Request models / validation
# ---------------------------------------------------------------------------
def _strip(value):
    return value.strip() if isinstance(value, str) else value


def _required_text(value, field_name):
    value = _strip(value)
    if not value:
        raise ValueError(f"{field_name} is required")
    return value


def _optional_email(value):
    value = _strip(value) or ""
    if value and not EMAIL_RE.match(value):
        raise ValueError("Enter a valid email address")
    return value


def _optional_phone(value):
    value = _strip(value) or ""
    if value and not PHONE_RE.match(value):
        raise ValueError("Enter a valid phone number")
    return value


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value):
        return _required_text(value, "Username")


class SupplierIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    contact_person: Optional[str] = ""
    phone: Optional[str] = ""
    email: Optional[str] = ""
    city: Optional[str] = ""

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        return _required_text(value, "Name")

    @field_validator("email")
    @classmethod
    def validate_email(cls, value):
        return _optional_email(value)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value):
        return _optional_phone(value)

    @field_validator("contact_person", "city")
    @classmethod
    def validate_optional_text(cls, value):
        return _strip(value) or ""


class ProductIn(BaseModel):
    sku: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=200)
    category: Optional[str] = ""
    supplier_id: Optional[int] = Field(default=None, ge=1)
    unit: str = Field(default="pcs", min_length=1, max_length=50)
    cost_price: float = Field(default=0, ge=0)
    sale_price: float = Field(default=0, ge=0)
    quantity: int = Field(default=0, ge=0)
    reorder_level: int = Field(default=10, ge=0)

    @field_validator("sku", "name", "unit")
    @classmethod
    def validate_required_text(cls, value):
        return _required_text(value, "This field")

    @field_validator("category")
    @classmethod
    def validate_category(cls, value):
        return _strip(value) or ""


class TxnIn(BaseModel):
    product_id: int = Field(ge=1)
    type: Literal["in", "out"]
    quantity: int = Field(gt=0)
    reference: Optional[str] = ""
    note: Optional[str] = ""

    @field_validator("reference", "note")
    @classmethod
    def validate_optional_text(cls, value):
        return _strip(value) or ""


# ---------------------------------------------------------------------------
# Public + auth routes
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health():
    return {"status": "ok", "service": "warehouse-inventory-system"}


@app.post("/api/auth/login")
def login(body: LoginIn):
    c = db()
    user = c.execute(
        "SELECT * FROM users WHERE username=?", (body.username,)
    ).fetchone()
    c.close()
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(401, "Invalid username or password")
    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "user": {"id": user["id"], "username": user["username"], "role": user["role"]},
    }


@app.get("/api/auth/me")
def me(current_user=Depends(get_current_user)):
    return current_user


PRODUCT_SQL = """SELECT p.*, s.name AS supplier_name,
  CASE WHEN p.quantity<=p.reorder_level THEN 1 ELSE 0 END AS low_stock
  FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id"""
TXN_SQL = """SELECT t.*, p.name AS product_name, p.sku FROM transactions t
  JOIN products p ON p.id=t.product_id"""


@app.get("/api/dashboard", dependencies=AUTH)
def dashboard():
    c = db()
    today = date.today().isoformat()

    def one(sql, args=()):
        return c.execute(sql, args).fetchone()[0]

    data = {
        "total_products": one("SELECT COUNT(*) FROM products"),
        "total_suppliers": one("SELECT COUNT(*) FROM suppliers"),
        "total_units": one("SELECT COALESCE(SUM(quantity),0) FROM products"),
        "inventory_value": one("SELECT COALESCE(SUM(quantity*cost_price),0) FROM products"),
        "low_stock_count": one("SELECT COUNT(*) FROM products WHERE quantity<=reorder_level"),
        "stock_in_today": one("SELECT COALESCE(SUM(quantity),0) FROM transactions WHERE type='in' AND created_at=?", (today,)),
        "stock_out_today": one("SELECT COALESCE(SUM(quantity),0) FROM transactions WHERE type='out' AND created_at=?", (today,)),
        "total_transactions": one("SELECT COUNT(*) FROM transactions"),
        "recent_transactions": rows(c.execute(TXN_SQL + " ORDER BY t.id DESC LIMIT 6")),
        "low_stock": rows(c.execute(PRODUCT_SQL + " WHERE p.quantity<=p.reorder_level ORDER BY p.quantity ASC")),
        "stock_by_category": rows(c.execute("SELECT category AS label, SUM(quantity) AS value FROM products GROUP BY category ORDER BY value DESC")),
    }
    c.close()
    return data


def list_all(table, search="", cols=()):
    c = db()
    if search and cols:
        where = " OR ".join(f"{col} LIKE ?" for col in cols)
        data = rows(c.execute(f"SELECT * FROM {table} WHERE {where} ORDER BY id DESC", tuple(f"%{search}%" for _ in cols)))
    else:
        data = rows(c.execute(f"SELECT * FROM {table} ORDER BY id DESC"))
    c.close()
    return data


def _integrity_error(exc):
    message = str(exc).lower()
    if "unique" in message:
        return HTTPException(409, "A record with the same unique value already exists")
    if "foreign key" in message:
        return HTTPException(400, "Referenced record does not exist")
    return HTTPException(400, f"Could not save: {exc}")


def insert(table, data):
    c = db()
    keys = list(data.keys())
    try:
        cur = c.execute(f"INSERT INTO {table}({','.join(keys)}) VALUES({','.join('?' * len(keys))})", [data[k] for k in keys])
        c.commit()
        rid = cur.lastrowid
    except sqlite3.IntegrityError as e:
        c.close()
        raise _integrity_error(e)
    row = dict(c.execute(f"SELECT * FROM {table} WHERE id=?", (rid,)).fetchone())
    c.close()
    return row


def update(table, rid, data):
    c = db()
    if not c.execute(f"SELECT id FROM {table} WHERE id=?", (rid,)).fetchone():
        c.close()
        raise HTTPException(404, "Record not found")
    keys = list(data.keys())
    try:
        c.execute(f"UPDATE {table} SET {','.join(k + '=?' for k in keys)} WHERE id=?", [data[k] for k in keys] + [rid])
        c.commit()
    except sqlite3.IntegrityError as e:
        c.close()
        raise _integrity_error(e)
    row = dict(c.execute(f"SELECT * FROM {table} WHERE id=?", (rid,)).fetchone())
    c.close()
    return row


def delete(table, rid):
    c = db()
    try:
        cur = c.execute(f"DELETE FROM {table} WHERE id=?", (rid,))
        c.commit()
    except sqlite3.IntegrityError:
        c.close()
        raise HTTPException(409, "Record is in use by other records and cannot be deleted")
    if cur.rowcount == 0:
        c.close()
        raise HTTPException(404, "Record not found")
    c.close()
    return {"deleted": rid}


@app.get("/api/suppliers", dependencies=AUTH)
def get_suppliers(search: str = ""):
    return list_all("suppliers", search, ("name", "contact_person", "phone", "city"))


@app.post("/api/suppliers", dependencies=AUTH)
def create_supplier(body: SupplierIn):
    return insert("suppliers", body.model_dump())


@app.put("/api/suppliers/{rid}", dependencies=AUTH)
def edit_supplier(rid: int, body: SupplierIn):
    return update("suppliers", rid, body.model_dump())


@app.delete("/api/suppliers/{rid}", dependencies=AUTH)
def del_supplier(rid: int):
    return delete("suppliers", rid)


PRODUCT_SORTS = {
    "id": "p.id",
    "name": "p.name",
    "sku": "p.sku",
    "category": "p.category",
    "quantity": "p.quantity",
    "cost_price": "p.cost_price",
    "sale_price": "p.sale_price",
    "reorder_level": "p.reorder_level",
}


def product_query(search="", category=""):
    sql = PRODUCT_SQL + " WHERE 1=1"
    args = []
    if search:
        sql += " AND (p.name LIKE ? OR p.sku LIKE ? OR p.category LIKE ?)"
        args += [f"%{search}%"] * 3
    if category:
        sql += " AND p.category=?"
        args.append(category)
    return sql, args


@app.get("/api/products/export.csv", dependencies=AUTH)
def export_products(search: str = "", category: str = ""):
    c = db()
    sql, args = product_query(search, category)
    data = rows(c.execute(sql + " ORDER BY p.name", args))
    c.close()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "sku", "name", "category", "supplier_name", "unit",
                     "cost_price", "sale_price", "quantity", "reorder_level", "low_stock"])
    for r in data:
        writer.writerow([r["id"], r["sku"], r["name"], r["category"], r["supplier_name"],
                         r["unit"], r["cost_price"], r["sale_price"], r["quantity"],
                         r["reorder_level"], r["low_stock"]])
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=products.csv"},
    )


@app.get("/api/products", dependencies=AUTH)
def get_products(
    search: str = "",
    category: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    sort_by: str = "name",
    sort_dir: str = Query("asc", pattern="^(asc|desc)$"),
):
    if sort_by not in PRODUCT_SORTS:
        raise HTTPException(400, f"Invalid sort_by. Allowed: {', '.join(sorted(PRODUCT_SORTS))}")
    c = db()
    sql, args = product_query(search, category)
    total = c.execute(f"SELECT COUNT(*) FROM ({sql})", args).fetchone()[0]
    order = f" ORDER BY {PRODUCT_SORTS[sort_by]} {sort_dir.upper()}, p.id ASC LIMIT ? OFFSET ?"
    items = rows(c.execute(sql + order, args + [page_size, (page - 1) * page_size]))
    c.close()
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }


@app.get("/api/products/low-stock", dependencies=AUTH)
def low_stock():
    c = db()
    data = rows(c.execute(PRODUCT_SQL + " WHERE p.quantity<=p.reorder_level ORDER BY p.quantity ASC"))
    c.close()
    return data


def validate_product(body: ProductIn, exclude_id=None):
    c = db()
    if body.supplier_id is not None and not c.execute(
        "SELECT id FROM suppliers WHERE id=?", (body.supplier_id,)
    ).fetchone():
        c.close()
        raise HTTPException(404, "Supplier not found")
    sql = "SELECT id FROM products WHERE (sku=? OR LOWER(name)=LOWER(?))"
    args = [body.sku, body.name]
    if exclude_id is not None:
        sql += " AND id!=?"
        args.append(exclude_id)
    duplicate = c.execute(sql, args).fetchone()
    c.close()
    if duplicate:
        raise HTTPException(409, "A product with the same SKU or name already exists")


@app.post("/api/products", dependencies=AUTH)
def create_product(body: ProductIn):
    validate_product(body)
    return insert("products", body.model_dump())


@app.put("/api/products/{rid}", dependencies=AUTH)
def edit_product(rid: int, body: ProductIn):
    validate_product(body, exclude_id=rid)
    return update("products", rid, body.model_dump())


@app.delete("/api/products/{rid}", dependencies=AUTH)
def del_product(rid: int):
    c = db()
    if not c.execute("SELECT id FROM products WHERE id=?", (rid,)).fetchone():
        c.close()
        raise HTTPException(404, "Product not found")
    c.execute("DELETE FROM transactions WHERE product_id=?", (rid,))
    c.commit()
    c.close()
    return delete("products", rid)


@app.get("/api/transactions", dependencies=AUTH)
def get_txns(search: str = "", type: str = ""):
    if type and type not in ("in", "out"):
        raise HTTPException(400, "Type must be 'in' or 'out'")
    c = db()
    sql = TXN_SQL + " WHERE 1=1"
    args = []
    if search:
        sql += " AND (p.name LIKE ? OR p.sku LIKE ? OR t.reference LIKE ?)"
        args += [f"%{search}%"] * 3
    if type:
        sql += " AND t.type=?"
        args.append(type)
    data = rows(c.execute(sql + " ORDER BY t.id DESC", args))
    c.close()
    return data


@app.post("/api/transactions", dependencies=AUTH)
def create_txn(body: TxnIn):
    c = db()
    product = c.execute("SELECT * FROM products WHERE id=?", (body.product_id,)).fetchone()
    if not product:
        c.close()
        raise HTTPException(404, "Product not found")
    if body.type == "out" and body.quantity > product["quantity"]:
        c.close()
        raise HTTPException(400, f"Only {product['quantity']} {product['unit']} in stock - cannot dispatch {body.quantity}")
    delta = body.quantity if body.type == "in" else -body.quantity
    c.execute("UPDATE products SET quantity=quantity+? WHERE id=?", (delta, body.product_id))
    cur = c.execute("INSERT INTO transactions(product_id,type,quantity,reference,note) VALUES(?,?,?,?,?)",
                    (body.product_id, body.type, body.quantity, body.reference, body.note))
    c.commit()
    row = dict(c.execute(TXN_SQL + " WHERE t.id=?", (cur.lastrowid,)).fetchone())
    row["new_quantity"] = c.execute("SELECT quantity FROM products WHERE id=?", (body.product_id,)).fetchone()[0]
    c.close()
    return row


@app.delete("/api/transactions/{rid}", dependencies=AUTH)
def del_txn(rid: int):
    c = db()
    txn = c.execute("SELECT * FROM transactions WHERE id=?", (rid,)).fetchone()
    if not txn:
        c.close()
        raise HTTPException(404, "Transaction not found")
    # reverse the stock effect so quantities stay correct
    delta = -txn["quantity"] if txn["type"] == "in" else txn["quantity"]
    c.execute("UPDATE products SET quantity=MAX(quantity+?,0) WHERE id=?", (delta, txn["product_id"]))
    c.execute("DELETE FROM transactions WHERE id=?", (rid,))
    c.commit()
    c.close()
    return {"deleted": rid}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
