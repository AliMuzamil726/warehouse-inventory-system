# Warehouse Inventory System

A complete warehouse inventory system: products, suppliers, stock in/out
transactions that update quantities automatically, and low-stock alerts.
Clean white professional UI with login-protected access.

**Stack:** React + Vite + Tailwind CSS (frontend) · Python FastAPI (backend) ·
SQLite local database (auto-created and seeded with sample Pakistani
suppliers/products/stock history on first run).

## Default login

| Username | Password |
|---|---|
| `admin` | `admin123` |

The admin user is seeded automatically on first backend start. Change the
JWT secret before real use (see Configuration below).

## Features
- **Authentication:** login page, JWT access tokens (HS256, PyJWT, expiry
  configurable), salted PBKDF2 password hashing, route guard, logout. Every
  API route except `/api/health` and `/api/auth/login` requires a valid
  `Authorization: Bearer <token>` header (401 otherwise).
- Dashboard: product/supplier counts, units in stock, inventory value at cost,
  low-stock alert count, stock in/out today, units-by-category bar chart,
  recent stock movement, low-stock warning panel — all computed live from DB.
- Products: CRUD with SKU, category (filter), supplier, unit, cost/sale price,
  quantity, reorder level. Server-side pagination, search, sorting, and
  **Export CSV**. Low-stock products are flagged in the list. SKU and product
  name are unique (duplicates return 409).
- Stock In / Out: record transactions (supplier delivery / dispatch) with
  reference and note. Quantity updates automatically; dispatching more than
  the available stock is blocked with a clear error. Deleting a transaction
  reverses its stock effect.
- Suppliers: CRUD with contact person, phone, email, city (email/phone format
  validated).
- Low Stock Alerts page: every product at or below its reorder level.
- Validation everywhere: Pydantic models on all inputs (required fields,
  non-negative prices/quantities, positive transaction quantities), clear
  400/404/409 errors, foreign-key integrity enforced in SQLite.
- UI polish: loading states, empty states, delete confirmation, success
  toasts, inline form validation messages.

## Run on Windows (easiest)
Double-click `START_WAREHOUSE_INVENTORY_SYSTEM.bat`. It checks Python/Node,
creates the backend virtual environment, installs libraries (including
PyJWT), starts the backend (port 8000) and frontend (port 5173), and opens
http://127.0.0.1:5173 in your browser. Log in with `admin` / `admin123`.

## Run manually
Backend:
```
cd backend
python -m venv .venv
.venv\Scripts\activate        (Windows)   |   source .venv/bin/activate (Mac/Linux)
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```
Frontend (second terminal):
```
cd frontend
npm install
npm run dev
```
Open http://127.0.0.1:5173 (Vite proxies `/api` to the backend on port 8000).

The SQLite database `backend/warehouse.db` is created and seeded automatically
on first backend start. Delete it to reset to sample data.

## Configuration
Environment variables (see `.env.example`):
- `JWT_SECRET` — secret used to sign tokens. A development default is used
  when unset; always set a long random value in production.
- `JWT_EXPIRY_HOURS` — token lifetime in hours (default `24`).
- `DATABASE_PATH` — optional override for the SQLite file location.

## Tests
```
cd backend
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest tests/test_api.py -v
```
Tests run against a temporary database and cover health, login
(success/failure), 401/200 on protected routes, the stock in/out workflow
(including over-dispatch rejection and low stock), validation errors,
pagination/search/sort, and CSV export.

## API
All endpoints except health and login require `Authorization: Bearer <token>`.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check (public) |
| POST | `/api/auth/login` | Log in, returns JWT access token |
| GET | `/api/auth/me` | Current logged-in user |
| GET | `/api/dashboard` | Dashboard stats, chart, low stock, recent movement |
| GET | `/api/products?page=&page_size=&search=&category=&sort_by=&sort_dir=` | Paginated products `{items,total,page,page_size}` |
| GET | `/api/products/export.csv` | Download products as CSV |
| POST | `/api/products` | Create product |
| GET | `/api/products/low-stock` | Products at/below reorder level |
| PUT/DELETE | `/api/products/{id}` | Edit / delete product |
| GET/POST | `/api/suppliers` | List (search) / create supplier |
| PUT/DELETE | `/api/suppliers/{id}` | Edit / delete supplier |
| GET/POST | `/api/transactions` | List (search, type) / record stock in/out (updates quantity) |
| DELETE | `/api/transactions/{id}` | Delete transaction (reverses stock effect) |

Interactive API docs: http://127.0.0.1:8000/docs
