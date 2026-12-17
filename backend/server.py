import os
from dotenv import load_dotenv

"""Portfolio Backend Server for FastAPI with MongoDB storage."""
import asyncio
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, Request, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
import uuid
from motor.motor_asyncio import AsyncIOMotorClient
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

print("AI Configuration Loaded:", {
    "openai": bool(os.getenv("OPENAI_API_KEY")),
    "anthropic": bool(os.getenv("ANTHROPIC_API_KEY")),
    "gemini": bool(os.getenv("GEMINI_API_KEY"))
})

# MongoDB connection setup (lazy - connect on first request)
mongo_url = os.environ.get('MONGO_URL', 'mongodb://localhost:27017').strip()
db_name = os.environ.get('DB_NAME', 'hanif_portfolio').strip()

_client = None
_db = None

def get_mongo_client():
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(mongo_url, serverSelectionTimeoutMS=8000)
    return _client

def get_db():
    global _db
    if _db is None:
        _db = get_mongo_client()[db_name]
    return _db

# Create the main app
app = FastAPI(title="Portfolio Backend")

# CORS middleware - crucial for frontend-backend communication
_default_origins = "http://localhost:3000,https://livinhislife-beta.vercel.app,https://livinhislife.vercel.app"
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "https://livinhislife-beta.vercel.app",
        "https://livinhislife.vercel.app",
        *[o.strip() for o in os.environ.get('FRONTEND_ORIGINS', _default_origins).split(',') if o.strip()],
    ],
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True,
)

# Store db getter in app state for route access
app.state.get_db = get_db

# Storage configuration - CRITICAL for Vercel: use DB storage since filesystem is read-only
from storage import use_db_storage, media_url

if not use_db_storage():
    print("WARNING: Local filesystem storage enabled (use USE_DB_STORAGE=true in .env for Vercel)")
    UPLOAD_DIR = ROOT_DIR / "uploads"
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
else:
    print("INFO: MongoDB GridFS storage enabled (required for Vercel deployment)")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Include route modules
from routes.articles import router as articles_router
from routes.portfolio import router as portfolio_router
from routes.auth import router as auth_router
from routes.ai import router as ai_router
from routes.media import router as media_router

api_router.include_router(articles_router)
api_router.include_router(portfolio_router)
api_router.include_router(auth_router)
api_router.include_router(ai_router)
api_router.include_router(media_router)


# Define Models
class StatusCheck(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    timestamp: datetime = Field(default_factory=datetime.now, freeze=True)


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


class ContentInput(BaseModel):
    title: str
    category: str
    description: Optional[str] = ""
    body: Optional[str] = ""
    images: list[str] = []
    metadata: dict = {}
    published: bool = False
    music_url: Optional[str] = ""
    music_title: Optional[str] = ""
    intro_video: Optional[str] = ""
    font: Optional[str] = ""


class FinishUpload(BaseModel):
    upload_id: str
    kind: str
    filename: str
    content_type: Optional[str] = ""


def make_slug(title: str) -> str:
    """Create URL-friendly slug from title."""
    slug = title.lower().strip()
    slug = slug.replace(" ", "-")
    slug = "".join(c for c in slug if c.isalnum() or c == "-")
    return slug or str(uuid.uuid4())[:8]


# ==============================================================================
# Routes
# ==============================================================================

# API Router registration
app.include_router(api_router)


# ==============================================================================
# Health check + graceful database-outage handling
# ==============================================================================
from fastapi.responses import JSONResponse  # noqa: E402
from pymongo.errors import PyMongoError  # noqa: E402

DB_DOWN_MESSAGE = "Server belum terhubung ke database. Coba lagi beberapa saat."


@app.get("/api/health", tags=["health"])
async def health(request: Request):
    """Liveness/readiness probe. Reports whether MongoDB is reachable."""
    db = get_db()
    try:
        await db.client.admin.command("ping")
        return {"status": "ok", "database": "connected"}
    except Exception as exc:  # noqa: BLE001
        return JSONResponse(
            status_code=503,
            content={
                "status": "error",
                "database": "unreachable",
                "detail": DB_DOWN_MESSAGE,
                "error": type(exc).__name__,
            },
        )


@app.exception_handler(PyMongoError)
async def _mongo_error_handler(request: Request, exc: PyMongoError):
    """Convert MongoDB connectivity/query failures into a clean 503 response."""
    return JSONResponse(status_code=503, content={"detail": DB_DOWN_MESSAGE})


@app.exception_handler(ConnectionError)
async def _connection_error_handler(request: Request, exc: ConnectionError):
    return JSONResponse(status_code=503, content={"detail": DB_DOWN_MESSAGE})


# ==============================================================================
# TEMPORARY SEED ENDPOINT (remove after seeding)
# ==============================================================================
from datetime import datetime, timezone  # noqa: E402
import uuid  # noqa: E402


@app.post("/api/_temp_seed", tags=["temp"])
async def temp_seed(request: Request):
    db = get_db()
    count = await db.portfolio_content.count_documents({})
    if count > 0:
        return {"seeded": False, "existing": count}
    doc = {
        "content_id": str(uuid.uuid4()),
        "kind": "novel",
        "category": "novel",
        "title": "Novel Perdana",
        "description": "Novel pertama yang diterbitkan.",
        "body": "",
        "images": [
            "/images/novel/sampul-depan.webp",
            "/images/novel/sampul-belakang.webp",
            "/images/novel/punggung.webp",
        ],
        "metadata": {
            "isbn": "9786349764513",
            "author": "Mohammad Hanifudin Fuadi",
            "publisher": "KNP",
            "year": "2026",
            "genre": "Fiksi",
        },
        "published": True,
        "music_url": "",
        "music_title": "",
        "intro_video": "",
        "font": "",
        "created_at": datetime.now(timezone.utc),
        "updated_at": datetime.now(timezone.utc),
    }
    await db.portfolio_content.insert_one(doc)
    await db.portfolio_settings.update_one(
        {"key": "main"},
        {
            "$set": {
                "key": "main",
                "hero_title": "Hanif | Narative Storyteller",
                "hero_subtitle": "Fotografi, esai, dan fragments tulis.",
                "about_text": "",
                "contact_email": "mhanifudinfuadi@gmail.com",
                "updated_at": datetime.now(timezone.utc),
            }
        },
        upsert=True,
    )
    return {"seeded": True, "content_id": doc["content_id"]}
