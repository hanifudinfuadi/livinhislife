from fastapi import APIRouter, HTTPException, Request, UploadFile, File, Depends
from fastapi.responses import JSONResponse
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timezone
import uuid
import os
import re
import shutil
import unicodedata
from pathlib import Path
from routes.auth import get_current_user, get_db
from routes.portfolio import MAX_IMAGE_BYTES, _looks_like_image
from storage import media_url, save_upload

router = APIRouter(prefix="/articles", tags=["articles"])

# Upload directory (relative to this file -> backend/uploads)
BASE_DIR = Path(__file__).parent.parent


def get_db(request: Request) -> AsyncIOMotorDatabase:
    return request.app.state.get_db()


class ArticleOut(BaseModel):
    article_id: str
    title: str
    slug: str
    excerpt: Optional[str] = ""
    body: Optional[str] = ""
    category: Optional[str] = "Journal"
    image_url: Optional[str] = ""
    intro_video: Optional[str] = ""
    music_url: Optional[str] = ""
    music_title: Optional[str] = ""
    font: Optional[str] = ""
    published: bool = True
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ArticleCreate(BaseModel):
    title: str
    excerpt: Optional[str] = ""
    body: Optional[str] = ""
    category: Optional[str] = "Journal"
    image_url: Optional[str] = ""
    intro_video: Optional[str] = ""
    music_url: Optional[str] = ""
    music_title: Optional[str] = ""
    font: Optional[str] = ""
    published: bool = True


class ArticleUpdate(BaseModel):
    title: Optional[str] = None
    excerpt: Optional[str] = None
    body: Optional[str] = None
    category: Optional[str] = None
    image_url: Optional[str] = None
    intro_video: Optional[str] = None
    music_url: Optional[str] = None
    music_title: Optional[str] = None
    font: Optional[str] = None
    published: Optional[bool] = None


def make_slug(title: str) -> str:
    # NFD + buang aksen, jadi "Café & Estetika" -> "cafe-estetika".
    slug = unicodedata.normalize("NFD", title)
    slug = "".join(c for c in slug if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", slug.lower()).strip("-") or str(uuid.uuid4())[:8]


@router.post("/upload-image")
async def upload_article_image(
    request: Request, file: UploadFile = File(...), user=Depends(get_current_user)
):
    """Upload an article cover image. Returns the public URL path."""
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")

    ext = Path(file.filename or "image.jpg").suffix.lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
        ext = ".jpg"

    data = await file.read()
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Ukuran gambar melebihi batas {MAX_IMAGE_BYTES // (1024 * 1024)} MB",
        )
    if not _looks_like_image(data[:12]):
        raise HTTPException(status_code=400, detail="Berkas bukan gambar yang valid")

    filename = f"{uuid.uuid4().hex}{ext}"
    await save_upload(get_db(request), filename, data)

    return {"image_url": media_url(filename)}


@router.post("/upload-video")
async def upload_article_video(
    request: Request, file: UploadFile = File(...), user=Depends(get_current_user)
):
    """Upload an article teaser video. Returns the public URL path."""
    if not file.content_type or not file.content_type.startswith("video/"):
        raise HTTPException(status_code=400, detail="File must be a video")

    ext = Path(file.filename or "teaser.mp4").suffix.lower()
    if ext not in {".mp4", ".webm", ".ogg"}:
        ext = ".mp4"

    filename = f"{uuid.uuid4().hex}{ext}"
    await save_upload(get_db(request), filename, await file.read())

    return {"video_url": media_url(filename)}


@router.post("/upload-audio")
async def upload_article_audio(
    request: Request, file: UploadFile = File(...), user=Depends(get_current_user)
):
    """Upload an article background audio (MP3). Returns the public URL path."""
    if not file.content_type or not file.content_type.startswith("audio/"):
        raise HTTPException(status_code=400, detail="File must be an audio")

    ext = Path(file.filename or "audio.mp3").suffix.lower()
    if ext not in {".mp3", ".ogg", ".wav", ".m4a"}:
        ext = ".mp3"

    filename = f"{uuid.uuid4().hex}{ext}"
    await save_upload(get_db(request), filename, await file.read())

    return {"audio_url": media_url(filename)}


@router.post("", response_model=ArticleOut)
@router.post("/", response_model=ArticleOut)
async def create_article(request: Request, data: ArticleCreate, user=Depends(get_current_user)):
    db = get_db(request)
    now = datetime.now(timezone.utc)
    article_id = str(uuid.uuid4())
    doc = {
        "article_id": article_id,
        "title": data.title,
        "slug": await unique_slug(db, make_slug(data.title)),
        "excerpt": data.excerpt or "",
        "body": data.body or "",
        "category": data.category or "Journal",
        "image_url": data.image_url or "",
        "intro_video": data.intro_video or "",
        "music_url": data.music_url or "",
        "music_title": data.music_title or "",
        "font": data.font or "",
        "published": data.published,
        "created_at": now,
        "updated_at": now,
    }
    await db.articles.insert_one(doc)
    return ArticleOut(**{k: v for k, v in doc.items() if k != "_id"})


async def _may_see_drafts(request: Request) -> bool:
    """True bila pengunjung sedang login sebagai admin (hanya mereka yang
    boleh melihat artikel draf)."""
    try:
        await get_current_user(request, request.cookies.get("session_token"))
        return True
    except HTTPException:
        return False


@router.get("", response_model=List[ArticleOut])
@router.get("/", response_model=List[ArticleOut])
async def list_articles(request: Request, published_only: bool = True):
    db = get_db(request)
    if not published_only:
        await get_current_user(request, request.cookies.get("session_token"))
    query = {"published": True} if published_only else {}
    docs = await db.articles.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return [ArticleOut(**d) for d in docs]


async def _find_article(db, key: str) -> dict | None:
    """Cari artikel lewat article_id (UUID) atau slug. Route /{article_id}
    lama tetap berfungsi karena UUID dikenali lebih dulu."""
    doc = await db.articles.find_one({"article_id": key}, {"_id": 0})
    if doc:
        return doc
    return await db.articles.find_one({"slug": key}, {"_id": 0})


class ArticleDraftInput(BaseModel):
    """Menyimpan draf dari dashboard admin, termasuk yang dibuat AI."""
    title: str
    excerpt: Optional[str] = ""
    body: Optional[str] = ""
    category: Optional[str] = "Journal"
    image_url: Optional[str] = ""
    intro_video: Optional[str] = ""
    music_url: Optional[str] = ""
    music_title: Optional[str] = ""
    font: Optional[str] = ""


# Bila beberapa artikel berjudul sama, beri akhiran -2, -3, dst agar
# /journal/:slug selalu menunjuk satu artikel saja.
async def unique_slug(db, base_slug: str, article_id: Optional[str] = None) -> str:
    slug = base_slug
    suffix = 2
    while True:
        existing = await db.articles.find_one({"slug": slug}, {"_id": 0, "article_id": 1})
        if not existing or existing.get("article_id") == article_id:
            return slug
        slug = f"{base_slug}-{suffix}"
        suffix += 1


@router.post("/draft", response_model=ArticleOut)
async def save_article_draft(request: Request, data: ArticleDraftInput, user=Depends(get_current_user)):
    """Simpan artikel yang baru ditulis sebagai draf (belum tayang).
    Dipakai tombol “Simpan sebagai draf di Journal” di Asisten Karya Tulis."""
    db = get_db(request)
    title = (data.title or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="Judul artikel wajib diisi")
    now = datetime.now(timezone.utc)
    doc = {
        "article_id": str(uuid.uuid4()),
        "title": title,
        "slug": await unique_slug(db, make_slug(title)),
        "excerpt": data.excerpt or "",
        "body": data.body or "",
        "category": data.category or "Journal",
        "image_url": data.image_url or "",
        "intro_video": data.intro_video or "",
        "music_url": data.music_url or "",
        "music_title": data.music_title or "",
        "font": data.font or "",
        "published": False,
        "created_at": now,
        "updated_at": now,
    }
    await db.articles.insert_one(doc)
    return ArticleOut(**{k: v for k, v in doc.items() if k != "_id"})


@router.get("/{article_id}", response_model=ArticleOut)
async def get_article(request: Request, article_id: str):
    db = get_db(request)
    doc = await _find_article(db, article_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Article not found")
    # Draf hanya terlihat admin; pengunjung biasa mendapat 404 (bukan bocoran).
    if not doc.get("published") and not await _may_see_drafts(request):
        raise HTTPException(status_code=404, detail="Article not found")
    return ArticleOut(**doc)


@router.put("/{article_id}", response_model=ArticleOut)
async def update_article(request: Request, article_id: str, data: ArticleUpdate, user=Depends(get_current_user)):
    db = get_db(request)
    existing = await db.articles.find_one({"article_id": article_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Article not found")

    update = {k: v for k, v in data.model_dump(exclude_unset=True).items() if v is not None}
    if "title" in update:
        update["slug"] = await unique_slug(db, make_slug(update["title"]), article_id)
    update["updated_at"] = datetime.now(timezone.utc)

    await db.articles.update_one({"article_id": article_id}, {"$set": update})
    doc = await db.articles.find_one({"article_id": article_id}, {"_id": 0})
    return ArticleOut(**doc)


@router.delete("/{article_id}")
async def delete_article(request: Request, article_id: str, user=Depends(get_current_user)):
    db = get_db(request)
    result = await db.articles.delete_one({"article_id": article_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Article not found")
    return {"message": "Article deleted", "article_id": article_id}
