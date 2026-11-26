from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Any

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from starlette.requests import Request
from starlette.responses import Response

BASE_DIR = Path(__file__).resolve().parent
SECRET_FILE = BASE_DIR / ".auth_secret"

SESSION_COOKIE_NAME = "sf_session"
SESSION_TTL_SECONDS = 7 * 24 * 60 * 60  # 7 days
VERIFY_EMAIL_TTL_SECONDS = 24 * 60 * 60  # 24 hours
RESET_PASSWORD_TTL_SECONDS = 30 * 60  # 30 minutes


def is_production() -> bool:
    return (
        os.environ.get("APP_ENV", "").lower() == "production"
        or os.environ.get("VERCEL", "") == "1"
    )


def require_email_verification() -> bool:
    env_val = os.environ.get("REQUIRE_EMAIL_VERIFICATION", "").strip().lower()
    if env_val in ("true", "1", "yes"):
        return True
    if env_val in ("false", "0", "no"):
        return False
    return bool(os.environ.get("SMTP_HOST", "").strip())


def _get_secret_key() -> str:
    env_secret = os.environ.get("AUTH_SECRET_KEY") or os.environ.get("SECRET_KEY")
    if env_secret and len(env_secret.strip()) >= 16:
        return env_secret.strip()
    if SECRET_FILE.exists():
        stored = SECRET_FILE.read_text(encoding="utf-8").strip()
        if len(stored) >= 32:
            return stored
    generated = secrets.token_hex(32)
    SECRET_FILE.write_text(generated, encoding="utf-8")
    return generated


_SERIALIZER = URLSafeTimedSerializer(_get_secret_key(), salt="scholarfind-auth-v1")


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    n, r, p = 16384, 8, 1
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=32)
    return f"scrypt${n}${r}${p}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, n_s, r_s, p_s, salt_hex, hash_hex = stored_hash.split("$", 5)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_s),
            r=int(r_s),
            p=int(p_s),
            dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def validate_password_strength(password: str) -> str | None:
    if len(password) < 8:
        return "Password must be at least 8 characters long."
    if not re.search(r"[A-Z]", password):
        return "Password must include at least one uppercase letter."
    if not re.search(r"[a-z]", password):
        return "Password must include at least one lowercase letter."
    if not re.search(r"\d", password):
        return "Password must include at least one number."
    return None


def validate_email(email: str) -> str | None:
    cleaned = email.strip().lower()
    if not cleaned or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", cleaned):
        return "Please enter a valid email address."
    return None


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_signed_token(payload: dict[str, Any]) -> str:
    return _SERIALIZER.dumps({**payload, "nonce": secrets.token_hex(8)})


def verify_signed_token(token: str, max_age: int) -> dict[str, Any] | None:
    try:
        data = _SERIALIZER.loads(token, max_age=max_age)
        if isinstance(data, dict):
            return data
        return None
    except (BadSignature, SignatureExpired):
        return None


def future_iso_seconds(seconds: int) -> str:
    return (
        datetime.now(timezone.utc) + timedelta(seconds=seconds)
    ).replace(microsecond=0).isoformat()


def is_expired_iso(iso_str: str) -> bool:
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return datetime.now(timezone.utc) >= dt
    except Exception:
        return True


def set_session_cookie(response: Response, raw_token: str, request: Request) -> None:
    is_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    cross_origin = bool(os.environ.get("CORS_ORIGINS", "").strip())
    samesite = "none" if (is_https and cross_origin) else "lax"
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=is_https,
        samesite=samesite,
        path="/",
    )


def clear_session_cookie(response: Response, request: Request) -> None:
    is_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    cross_origin = bool(os.environ.get("CORS_ORIGINS", "").strip())
    samesite = "none" if (is_https and cross_origin) else "lax"
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        secure=is_https,
        samesite=samesite,
        httponly=True,
    )


def extract_session_token(request: Request) -> str | None:
    cookie_val = request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_val:
        return cookie_val.strip()
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return None


def get_app_base_url(request: Request) -> str:
    env_url = os.environ.get("APP_BASE_URL", "").strip().rstrip("/")
    if env_url:
        return env_url
    origin = request.headers.get("origin", "").strip().rstrip("/")
    if origin:
        return origin
    return str(request.base_url).rstrip("/")


def send_auth_email(to_email: str, subject: str, body_text: str) -> bool:
    """Send transactional auth email if SMTP env vars are configured. Returns True if sent via SMTP."""
    host = os.environ.get("SMTP_HOST", "").strip()
    if not host:
        return False

    port = int(os.environ.get("SMTP_PORT", "587"))
    user = os.environ.get("SMTP_USER", "").strip()
    password = os.environ.get("SMTP_PASS", "").strip()
    sender = os.environ.get("SMTP_FROM", user or "noreply@scholarfind.in").strip()

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender
    msg["To"] = to_email
    msg.set_content(body_text)

    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=10) as server:
            if user and password:
                server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=10) as server:
            server.ehlo()
            if os.environ.get("SMTP_USE_TLS", "true").lower() != "false":
                server.starttls()
                server.ehlo()
            if user and password:
                server.login(user, password)
            server.send_message(msg)
    return True
