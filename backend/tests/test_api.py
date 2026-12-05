import os
import sys
import tempfile

# Point the app at a throwaway database before importing it.
_TMP = tempfile.mkdtemp(prefix="warehouse-test-")
os.environ["DATABASE_PATH"] = os.path.join(_TMP, "test-warehouse.db")
os.environ["JWT_SECRET"] = "test-secret"
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

client = TestClient(main.app)


def auth_headers():
    res = client.post(
        "/api/auth/login", json={"username": "admin", "password": "admin123"}
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_health_is_public():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_login_ok_and_me():
    headers = auth_headers()
    res = client.get("/api/auth/me", headers=headers)
    assert res.status_code == 200
    assert res.json()["username"] == "admin"


def test_login_wrong_password():
    res = client.post(
        "/api/auth/login", json={"username": "admin", "password": "wrong"}
    )
    assert res.status_code == 401


def test_protected_route_requires_token():
    assert client.get("/api/products").status_code == 401
    assert client.get("/api/dashboard").status_code == 401
    bad = {"Authorization": "Bearer not-a-real-token"}
    assert client.get("/api/products", headers=bad).status_code == 401
    assert client.get("/api/products", headers=auth_headers()).status_code == 200


def test_stock_movement_workflow():
    headers = auth_headers()
    created = client.post(
        "/api/products",
        json={
            "sku": "TST-001",
            "name": "Test Widget",
            "category": "Testing",
            "unit": "pcs",
            "cost_price": 100,
            "sale_price": 150,
            "quantity": 10,
            "reorder_level": 3,
        },
        headers=headers,
    )
    assert created.status_code == 200, created.text
    product_id = created.json()["id"]

    stock_in = client.post(
        "/api/transactions",
        json={"product_id": product_id, "type": "in", "quantity": 5,
              "reference": "PO-TEST"},
        headers=headers,
    )
    assert stock_in.status_code == 200, stock_in.text
    assert stock_in.json()["new_quantity"] == 15

    stock_out = client.post(
        "/api/transactions",
        json={"product_id": product_id, "type": "out", "quantity": 4,
              "reference": "INV-TEST"},
        headers=headers,
    )
    assert stock_out.status_code == 200, stock_out.text
    assert stock_out.json()["new_quantity"] == 11

    # Dispatching more than available stock is blocked.
    too_much = client.post(
        "/api/transactions",
        json={"product_id": product_id, "type": "out", "quantity": 999},
        headers=headers,
    )
    assert too_much.status_code == 400

    # Low-stock endpoint still works.
    low = client.get("/api/products/low-stock", headers=headers)
    assert low.status_code == 200
    assert all(p["quantity"] <= p["reorder_level"] for p in low.json())


def test_validation_errors():
    headers = auth_headers()
    # Negative price / quantity rejected by Pydantic.
    res = client.post(
        "/api/products",
        json={"sku": "BAD-001", "name": "Bad Product", "cost_price": -1,
              "quantity": -2},
        headers=headers,
    )
    assert res.status_code == 422
    # Invalid supplier email.
    res = client.post(
        "/api/suppliers",
        json={"name": "Test Supplier", "email": "not-an-email"},
        headers=headers,
    )
    assert res.status_code == 422
    # Duplicate SKU conflicts.
    products = client.get(
        "/api/products", params={"page_size": 1}, headers=headers
    ).json()["items"]
    res = client.post(
        "/api/products",
        json={"sku": products[0]["sku"], "name": "Completely Different Name"},
        headers=headers,
    )
    assert res.status_code == 409
    # Unknown referenced supplier.
    res = client.post(
        "/api/products",
        json={"sku": "BAD-002", "name": "Orphan Product", "supplier_id": 999999},
        headers=headers,
    )
    assert res.status_code == 404
    # Zero-quantity transaction rejected.
    res = client.post(
        "/api/transactions",
        json={"product_id": products[0]["id"], "type": "in", "quantity": 0},
        headers=headers,
    )
    assert res.status_code == 422


def test_pagination_search_and_sort():
    headers = auth_headers()
    res = client.get(
        "/api/products",
        params={"page": 1, "page_size": 3, "sort_by": "name", "sort_dir": "asc"},
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["page"] == 1 and data["page_size"] == 3
    assert data["total"] >= len(data["items"]) == 3
    names = [item["name"] for item in data["items"]]
    assert names == sorted(names)

    page2 = client.get(
        "/api/products", params={"page": 2, "page_size": 3}, headers=headers
    ).json()
    assert page2["page"] == 2
    assert {i["id"] for i in page2["items"]}.isdisjoint(
        {i["id"] for i in data["items"]}
    )

    search = client.get(
        "/api/products", params={"search": "Rice"}, headers=headers
    ).json()
    assert search["total"] >= 1
    assert all("Rice" in i["name"] for i in search["items"])

    bad_sort = client.get(
        "/api/products", params={"sort_by": "password"}, headers=headers
    )
    assert bad_sort.status_code == 400


def test_csv_export():
    headers = auth_headers()
    assert client.get("/api/products/export.csv").status_code == 401
    res = client.get("/api/products/export.csv", headers=headers)
    assert res.status_code == 200
    assert "text/csv" in res.headers["content-type"]
    lines = res.text.strip().splitlines()
    assert lines[0].startswith("id,sku,name,category")
    assert len(lines) > 1
