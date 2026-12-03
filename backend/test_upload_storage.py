import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from routes import portfolio
import storage


class FakeQuery:
    def sort(self, *args, **kwargs):
        return self

    async def to_list(self, limit):
        return []

    def __aiter__(self):
        return self

    async def __anext__(self):
        raise StopAsyncIteration


class FakeCollection:
    async def update_one(self, *args, **kwargs):
        return None

    def find(self, *args, **kwargs):
        return FakeQuery()


class FakeBucket:
    def __init__(self, fail_with=None):
        self.fail_with = fail_with
        self.uploads = []

    def find(self, *args, **kwargs):
        return FakeQuery()

    async def upload_from_stream(self, filename, stream, metadata=None):
        if self.fail_with:
            raise self.fail_with
        data = stream.read() if hasattr(stream, "read") else stream
        self.uploads.append((filename, data, metadata))
        return "id"


class FakeDb:
    def __getitem__(self, name):
        return self

    media = FakeCollection()
    media_metadata = FakeCollection()


def build_app(bucket):
    app = FastAPI()
    app.state.get_db = lambda: FakeDb()
    app.include_router(portfolio.router, prefix="/api")

    user = type("User", (), {"user_id": "u-test", "email": "admin@example.com"})()

    async def fake_user():
        return user

    app.dependency_overrides[portfolio.get_current_user] = fake_user
    return app


PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"payload" * 200


@pytest.fixture(autouse=True)
def gridfs_backend(monkeypatch):
    monkeypatch.setenv("USE_DB_STORAGE", "true")
    monkeypatch.delenv("CLOUDINARY_URL", raising=False)
    monkeypatch.setattr(portfolio, "_prune_chunks", lambda *a, **k: None)


def upload(client, upload_id="t-1"):
    part = client.post(
        "/api/portfolio/upload-part",
        data={"upload_id": upload_id, "index": "0"},
        files={"file": ("part-0.bin", PNG_BYTES, "application/octet-stream")},
    )
    assert part.status_code == 200, part.text
    return client.post(
        "/api/portfolio/upload-finish",
        json={"upload_id": upload_id, "kind": "image", "filename": "sampul-utuh.png", "content_type": "image/png"},
    )


def test_upload_finish_saves_to_gridfs(monkeypatch):
    bucket = FakeBucket()
    monkeypatch.setattr(storage, "_bucket", lambda db: bucket)
    client = TestClient(build_app(bucket))
    response = upload(client)
    assert response.status_code == 200, response.text
    assert response.json()["url"].startswith("/api/media/")
    assert bucket.uploads and bucket.uploads[0][2]["content_type"].startswith("image/")


def test_upload_finish_storage_failure_returns_structured_503(monkeypatch):
    bucket = FakeBucket(fail_with=RuntimeError("gridfs down"))
    monkeypatch.setattr(storage, "_bucket", lambda db: bucket)
    client = TestClient(build_app(bucket), raise_server_exceptions=False)
    response = upload(client, upload_id="t-503")
    assert response.status_code == 503
    body = response.json()
    assert "detail" in body
    assert "penyimpanan" in body["detail"].lower()