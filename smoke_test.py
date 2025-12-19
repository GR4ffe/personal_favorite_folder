"""Minimal smoke tests for API endpoints.
Run with: python smoke_test.py
Uses a temporary data directory so it won't touch real data.
"""
import os
import tempfile

# Point DB to a temp directory before importing app
os.environ.setdefault("PERSONAL_KB_DATA_DIR", tempfile.mkdtemp(prefix="kb_test_"))

from app import app  # noqa: E402


def run():
    client = app.test_client()

    # Health
    resp = client.get("/api/health")
    assert resp.status_code == 200

    # Create tag
    tag_resp = client.post("/api/tags", json={"name": "test"})
    assert tag_resp.status_code in (200, 201)
    tag_id = tag_resp.get_json()["id"]

    # Create item
    item_resp = client.post(
        "/api/items",
        json={
            "title": "Example",
            "type": "note",
            "content": "Hello",
            "tags": [{"id": tag_id}],
        },
    )
    assert item_resp.status_code == 201
    item_id = item_resp.get_json()["id"]

    # List
    list_resp = client.get("/api/items")
    assert list_resp.status_code == 200
    assert any(i["id"] == item_id for i in list_resp.get_json())

    # Update
    upd_resp = client.put(f"/api/items/{item_id}", json={"is_favorite": True})
    assert upd_resp.status_code == 200
    assert upd_resp.get_json()["is_favorite"] is True

    # Export
    exp_resp = client.get("/api/export?format=json")
    assert exp_resp.status_code == 200

    # Delete
    del_resp = client.delete(f"/api/items/{item_id}")
    assert del_resp.status_code == 200

    print("Smoke tests passed.")


if __name__ == "__main__":
    run()
