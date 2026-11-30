from datetime import datetime, timezone, timedelta
from typing import Optional
import base64
import hashlib
import hmac
import os
import secrets
import smtplib
from email.message import EmailMessage
from email.utils import formataddr

from fastapi import APIRouter, Cookie, HTTPException, Request, Response
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, EmailStr, Field, field_validator
from pymongo import ReturnDocument
from starlette.concurrency import run_in_threadpool

import sys
from pathlib import Path
sys.path.append(str(Path(__file__).parent.parent))
from models import User, PasswordResetToken

router = APIRouter(prefix="/auth", tags=["auth"])
SESSION_DAYS = 7
LOGIN_WINDOW_MINUTES = 15
MAX_LOGIN_ATTEMPTS = 5


class AdminLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)

    @field_validator("password")
    @classmethod
    def validate_password_format(cls, value: str) -> str:
        if not value.isascii() or not value.isalnum() or not any(char.isalpha() for char in value) or not any(char.isdigit() for char in value):
            raise ValueError("Kata sandi harus memakai huruf dan angka saja")
        return value


def get_db(request: Request) -> AsyncIOMotorDatabase:
    return request.app.state.get_db()


def _admin_email() -> str:
    return os.getenv("ADMIN_EMAIL", "").strip().lower()


def _verify_password(password: str, encoded_hash: str) -> bool:
    try:
        scheme, rounds, salt, expected = encoded_hash.split("$", 3)
        iterations = int(rounds)
        if scheme != "pbkdf2_sha256" or not 300_000 <= iterations <= 2_000_000:
            return False
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations
        )
        return hmac.compare_digest(
            base64.urlsafe_b64encode(actual).decode("ascii").rstrip("="), expected
        )
    except (ValueError, TypeError):
        return False


def _login_key(email: str, client_host: str) -> str:
    raw = f"{email.strip().lower()}:{client_host or 'unknown'}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _session_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


async def _check_login_limit(db, key: str, now: datetime) -> None:
    record = await db.auth_login_attempts.find_one({"key": key}, {"_id": 0})
    locked_until = record.get("locked_until") if record else None
    if locked_until and locked_until.tzinfo is None:
        locked_until = locked_until.replace(tzinfo=timezone.utc)
    if locked_until and locked_until > now:
        raise HTTPException(status_code=429, detail="Terlalu banyak percobaan. Coba lagi 15 menit.")
    attempts = record.get("attempts", []) if record else []
    cutoff = now - timedelta(minutes=LOGIN_WINDOW_MINUTES)
    recent_attempts = [
        attempt.replace(tzinfo=timezone.utc) if attempt.tzinfo is None else attempt
        for attempt in attempts
        if (attempt.replace(tzinfo=timezone.utc) if attempt.tzinfo is None else attempt) > cutoff
    ]
    if locked_until or len(recent_attempts) != len(attempts):
        await db.auth_login_attempts.update_one(
            {"key": key}, {"$set": {"attempts": recent_attempts, "locked_until": None}}
        )
    if len(recent_attempts) >= MAX_LOGIN_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Terlalu banyak percobaan. Coba lagi 15 menit.")


async def _record_login_failure(db, key: str, now: datetime) -> None:
    record = await db.auth_login_attempts.find_one_and_update(
        {"key": key},
        {
            "$push": {"attempts": {"$each": [now], "$slice": -MAX_LOGIN_ATTEMPTS}},
            "$set": {"expires_at": now + timedelta(hours=1)},
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    if len(record.get("attempts", [])) >= MAX_LOGIN_ATTEMPTS:
        await db.auth_login_attempts.update_one(
            {"key": key},
            {"$set": {"locked_until": now + timedelta(minutes=LOGIN_WINDOW_MINUTES)}},
        )


def _set_session_cookie(request: Request, response: Response, token: str) -> None:
    is_https = os.getenv("COOKIE_SECURE", str(request.url.scheme == "https")).lower() == "true"
    response.set_cookie(
        key="session_token",
        value=token,
        httponly=True,
        secure=is_https,
        samesite="none" if is_https else "lax",
        path="/",
        max_age=SESSION_DAYS * 24 * 60 * 60,
    )


async def get_current_user(
    request: Request, session_token: Optional[str] = Cookie(None)
) -> User:
    db = get_db(request)
    if session_token and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("Origin", "")
        allowed_origins = {
            value.strip().rstrip("/")
            for value in os.getenv(
                "FRONTEND_ORIGINS",
                "http://localhost:3000,https://livinhislife-beta.vercel.app,https://livinhislife.vercel.app",
            ).split(",")
            if value.strip()
        }
        allowed_origins.update({
            "https://livinhislife-beta.vercel.app",
            "https://livinhislife.vercel.app",
        })
        # Also allow the request's own host (same-origin) so any Vercel
        # deployment domain works without hardcoding each preview URL.
        request_host = request.headers.get("Host", "").split(":")[0]
        if request_host:
            allowed_origins.add(f"https://{request_host}")
            allowed_origins.add(f"http://{request_host}")
        if origin.rstrip("/") not in allowed_origins:
            raise HTTPException(status_code=403, detail="Request origin is not allowed")
    token = session_token
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.split(" ", 1)[1]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    session_doc = await db.user_sessions.find_one(
        {"session_token_hash": _session_digest(token)}, {"_id": 0}
    )
    if not session_doc:
        raise HTTPException(status_code=401, detail="Invalid session")
    configured_hash = await _resolve_admin_password_hash(db, _admin_email())
    current_credential_version = hashlib.sha256(configured_hash.encode("utf-8")).hexdigest()
    if not hmac.compare_digest(
        session_doc.get("credential_version", ""), current_credential_version
    ):
        await db.user_sessions.delete_one({"session_token_hash": _session_digest(token)})
        raise HTTPException(status_code=401, detail="Credentials changed; please sign in again")
    expires_at = session_doc["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        await db.user_sessions.delete_one({"session_token_hash": _session_digest(token)})
        raise HTTPException(status_code=401, detail="Session expired")

    user_doc = await db.users.find_one({"user_id": session_doc["user_id"]}, {"_id": 0})
    if not user_doc:
        raise HTTPException(status_code=404, detail="User not found")
    user = User(**user_doc)
    admin_email = _admin_email()
    if not admin_email or user.email.strip().lower() != admin_email:
        raise HTTPException(status_code=403, detail="Admin access is not configured for this account")
    return user


@router.post("/login")
async def login(request: Request, response: Response, data: AdminLogin):
    admin_email = _admin_email()
    if not admin_email:
        raise HTTPException(status_code=503, detail="Admin credentials are not configured")

    db = get_db(request)
    password_hash = await _resolve_admin_password_hash(db, admin_email)
    if not password_hash:
        raise HTTPException(status_code=503, detail="Admin credentials are not configured")

    now = datetime.now(timezone.utc)
    key = _login_key(data.email, request.client.host if request.client else "unknown")
    await _check_login_limit(db, key, now)

    password_matches = await run_in_threadpool(_verify_password, data.password, password_hash)
    if not (data.email.strip().lower() == admin_email and password_matches):
        await _record_login_failure(db, key, now)
        raise HTTPException(status_code=401, detail="Email atau kata sandi tidak sesuai")

    await db.auth_login_attempts.delete_one({"key": key})
    user_doc = await db.users.find_one({"email": admin_email}, {"_id": 0})
    if not user_doc:
        user_doc = {
            "user_id": f"admin_{secrets.token_hex(8)}",
            "email": admin_email,
            "name": os.getenv("ADMIN_NAME", "Admin"),
            "picture": None,
            "created_at": now,
        }
        await db.users.insert_one(user_doc.copy())

    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(days=SESSION_DAYS)
    await db.user_sessions.insert_one({
        "user_id": user_doc["user_id"],
        "session_token_hash": _session_digest(token),
        "credential_version": hashlib.sha256(password_hash.encode("utf-8")).hexdigest(),
        "expires_at": expires_at,
        "created_at": now,
    })
    _set_session_cookie(request, response, token)
    return User(**{key: value for key, value in user_doc.items() if key != "_id"})


@router.get("/me")
async def get_current_user_endpoint(
    request: Request, session_token: Optional[str] = Cookie(None)
):
    return await get_current_user(request, session_token)


@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    session_token: Optional[str] = Cookie(None),
):
    if session_token:
        await get_db(request).user_sessions.delete_one(
            {"session_token_hash": _session_digest(session_token)}
        )
    is_https = os.getenv("COOKIE_SECURE", str(request.url.scheme == "https")).lower() == "true"
    response.delete_cookie(
        key="session_token",
        path="/",
        secure=is_https,
        httponly=True,
        samesite="none" if is_https else "lax",
    )
    return {"message": "Logged out successfully"}


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=6, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password_format(cls, value: str) -> str:
        if not value.isascii() or not value.isalnum() or not any(char.isalpha() for char in value) or not any(char.isdigit() for char in value):
            raise ValueError("Kata sandi harus memakai huruf dan angka saja")
        return value


RESET_TOKEN_EXPIRY_MINUTES = 15


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _generate_password_hash(password: str, iterations: int = 600_000) -> str:
    salt = secrets.token_hex(16)
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
    encoded = base64.urlsafe_b64encode(actual).decode("ascii").rstrip("=")
    return f"pbkdf2_sha256${iterations}${salt}${encoded}"


def _env_flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes"}


def _public_base_url(request: Request) -> str:
    """Website address used inside emails (must be clickable by the recipient)."""
    configured = os.getenv("SITE_URL", "").strip().rstrip("/")
    if configured:
        return configured
    return (os.getenv("FRONTEND_URL", "").strip().rstrip("/")) or str(request.base_url).rstrip("/")


def _send_reset_email(to_address: str, reset_link: str) -> None:
    """Send the reset link over SMTP (Yahoo/Gmail/any provider).

    Credentials come from SMTP_HOST / SMTP_USER / SMTP_PASS. Port 465 uses
    SSL, everything else (587) upgrades with STARTTLS. Raises on failure so
    the caller can fall back instead of pretending an email went out.
    """
    host = os.getenv("SMTP_HOST", "").strip()
    user = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASS", "").strip()
    if not host or not user or not password:
        raise RuntimeError("SMTP is not configured")
    port = int(os.getenv("SMTP_PORT", "465").strip() or "465")
    sender = os.getenv("SMTP_FROM", "").strip() or user
    message = EmailMessage()
    message["Subject"] = "Reset kata sandi panel admin"
    message["From"] = formataddr((os.getenv("SMTP_FROM_NAME", "Hanif Portfolio"), sender))
    message["To"] = to_address
    message.set_content(
        "Halo,\n\n"
        "Kami menerima permintaan untuk mengatur ulang kata sandi panel admin.\n"
        f"Buka tautan berikut (berlaku {RESET_TOKEN_EXPIRY_MINUTES} menit):\n\n"
        f"{reset_link}\n\n"
        "Abaikan email ini bila Anda tidak meminta reset kata sandi.\n"
    )
    message.add_alternative(
        f"""<div style="font-family:Georgia,serif;color:#1c1c1c;line-height:1.6">
  <p>Halo,</p>
  <p>Kami menerima permintaan untuk mengatur ulang kata sandi panel admin.</p>
  <p><a href="{reset_link}" style="display:inline-block;padding:12px 22px;background:#1c1c1c;color:#fff;text-decoration:none;border-radius:6px">Atur ulang kata sandi</a></p>
  <p style="font-size:13px;color:#666">Tautan berlaku {RESET_TOKEN_EXPIRY_MINUTES} menit. Abaikan email ini bila Anda tidak meminta reset kata sandi.</p>
</div>""",
        subtype="html",
    )
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=20) as server:
            server.login(user, password)
            server.send_message(message)
    else:
        with smtplib.SMTP(host, port, timeout=20) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(user, password)
            server.send_message(message)


async def _resolve_admin_password_hash(db, admin_email: str) -> str:
    """Return the password hash stored in DB if present, otherwise fall back to env."""
    user_doc = await db.users.find_one({"email": admin_email}, {"_id": 0, "password_hash": 1})
    if user_doc and user_doc.get("password_hash"):
        return user_doc["password_hash"]
    return os.getenv("ADMIN_PASSWORD_HASH", "")


@router.post("/forgot-password")
async def forgot_password(request: Request, data: ForgotPasswordRequest):
    admin_email = _admin_email()
    if not admin_email or data.email.strip().lower() != admin_email:
        raise HTTPException(status_code=404, detail="Email tidak ditemukan")
    if not os.getenv("SMTP_HOST", "").strip() and not _env_flag("ALLOW_RESET_TOKEN_RESPONSE"):
        # Never create a reset token that cannot be delivered: without email
        # the token would only be reachable through the database owner.
        raise HTTPException(
            status_code=503,
            detail=(
                "Pengiriman email reset belum aktif. Hubungi administrator untuk "
                "mengatur ulang kata sandi."
            ),
        )
    db = get_db(request)
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(minutes=RESET_TOKEN_EXPIRY_MINUTES)
    await db.password_reset_tokens.insert_one({
        "token_hash": _hash_token(token),
        "user_id": f"admin_{secrets.token_hex(8)}",
        "email": admin_email,
        "expires_at": expires_at,
        "used": False,
        "created_at": now,
    })
    reset_link = f"{_public_base_url(request)}/reset-password?token={token}"
    if os.getenv("SMTP_HOST", "").strip():
        try:
            await run_in_threadpool(_send_reset_email, admin_email, reset_link)
            return {"message": "Link reset password telah dikirim ke email Anda."}
        except Exception:  # noqa: BLE001 - SMTP down must not block the reset
            pass
    # Only expose the raw token when explicitly allowed (self-hosted setups
    # without email). On public deployments it would let anyone reset the
    # admin password.
    if _env_flag("ALLOW_RESET_TOKEN_RESPONSE"):
        return {"message": "Token reset password telah dibuat.", "reset_token": token}
    return {
        "message": (
            "Email reset belum dapat dikirim karena layanan email belum aktif. "
            "Hubungi administrator untuk mengatur ulang kata sandi."
        )
    }


@router.post("/reset-password")
async def reset_password(request: Request, data: ResetPasswordRequest):
    db = get_db(request)
    now = datetime.now(timezone.utc)
    token_hash = _hash_token(data.token)
    record = await db.password_reset_tokens.find_one({"token_hash": token_hash}, {"_id": 0})
    if not record:
        raise HTTPException(status_code=400, detail="Token tidak valid")
    expires_at = record["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < now or record.get("used"):
        raise HTTPException(status_code=400, detail="Token telah kadaluarsa atau sudah digunakan")
    admin_email = _admin_email()
    new_hash = _generate_password_hash(data.new_password)
    result = await db.users.update_one(
        {"email": admin_email},
        {"$set": {"password_hash": new_hash, "updated_at": now}},
    )
    if not result.matched_count:
        # The login helper only reads users.password_hash when the document
        # exists, so create/refresh it instead of silently resetting nothing.
        await db.users.update_one(
            {"email": admin_email},
            {
                "$set": {"password_hash": new_hash, "updated_at": now},
                "$setOnInsert": {
                    "user_id": f"admin_{secrets.token_hex(8)}",
                    "email": admin_email,
                    "name": os.getenv("ADMIN_NAME", "Admin"),
                    "picture": None,
                    "created_at": now,
                },
            },
            upsert=True,
        )
    await db.password_reset_tokens.update_one(
        {"token_hash": token_hash},
        {"$set": {"used": True}},
    )
    # Sessions are stored by user_id, not email, so revoke by the user's id;
    # otherwise old tokens survive a password reset.
    user_doc = await db.users.find_one({"email": admin_email}, {"_id": 0, "user_id": 1})
    revoked = {"email": admin_email}
    if user_doc and user_doc.get("user_id"):
        revoked = {"user_id": user_doc["user_id"]}
    await db.user_sessions.delete_many(revoked)
    return {"message": "Kata sandi telah direset. Silakan masuk dengan kata sandi baru."}
