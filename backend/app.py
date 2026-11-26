from __future__ import annotations

import json
import os
import uuid
from pathlib import Path
from typing import Any

import uvicorn
from starlette.applications import Starlette
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from auth import (
    RESET_PASSWORD_TTL_SECONDS,
    SESSION_TTL_SECONDS,
    VERIFY_EMAIL_TTL_SECONDS,
    clear_session_cookie,
    create_signed_token,
    extract_session_token,
    future_iso_seconds,
    get_app_base_url,
    hash_password,
    hash_token,
    is_expired_iso,
    is_production,
    require_email_verification,
    send_auth_email,
    set_session_cookie,
    validate_email,
    validate_password_strength,
    verify_password,
    verify_signed_token,
)
from db import (
    BASE_DIR,
    UPLOAD_DIR,
    create_user_workspace,
    get_connection,
    init_db,
    utc_now_iso,
)
from engine import (
    add_agent_log,
    evaluate_scholarship,
    format_inr,
    parse_scholarship_row,
    run_autopilot_scan,
)

init_db()


def _serialize_user(user_row: Any) -> dict[str, Any]:
    return {
        "id": user_row["id"],
        "full_name": user_row["full_name"],
        "email": user_row["email"],
        "email_verified": bool(user_row["email_verified"]),
        "created_at": user_row["created_at"],
    }


def _compute_onboarding_completed(profile: dict[str, Any]) -> bool:
    required_fields = [
        profile.get("state"),
        profile.get("college"),
        profile.get("degree_level"),
        profile.get("course"),
    ]
    has_strings = all(isinstance(v, str) and v.strip() != "" for v in required_fields)
    has_numbers = (
        profile.get("marks_12th") is not None
        and profile.get("family_income_inr") is not None
    )
    return has_strings and has_numbers


def _create_session_for_user(conn: Any, user_id: str) -> str:
    raw_token = create_signed_token({"uid": user_id, "typ": "session"})
    token_hash = hash_token(raw_token)
    now = utc_now_iso()
    expires_at = future_iso_seconds(SESSION_TTL_SECONDS)
    conn.execute(
        """
        INSERT INTO sessions (id, user_id, token_hash, expires_at, revoked_at, created_at)
        VALUES (?, ?, ?, ?, '', ?)
        """,
        (f"sess-{uuid.uuid4().hex[:12]}", user_id, token_hash, expires_at, now),
    )
    return raw_token


def _create_auth_token(conn: Any, user_id: str, token_type: str, ttl_seconds: int) -> str:
    raw_token = create_signed_token({"uid": user_id, "typ": token_type})
    token_hash = hash_token(raw_token)
    now = utc_now_iso()
    expires_at = future_iso_seconds(ttl_seconds)
    conn.execute(
        """
        INSERT INTO auth_tokens (id, user_id, token_hash, token_type, expires_at, used_at, created_at)
        VALUES (?, ?, ?, ?, ?, '', ?)
        """,
        (f"tok-{uuid.uuid4().hex[:12]}", user_id, token_hash, token_type, expires_at, now),
    )
    return raw_token


def _authenticate_request(request: Request) -> tuple[dict[str, Any], str, bool] | None:
    raw_token = extract_session_token(request)
    if not raw_token:
        return None
    decoded = verify_signed_token(raw_token, max_age=SESSION_TTL_SECONDS)
    if not decoded or decoded.get("typ") != "session":
        return None
    token_hash = hash_token(raw_token)
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT s.id AS session_id, s.expires_at, s.revoked_at,
                   u.id, u.full_name, u.email, u.email_verified, u.created_at,
                   p.onboarding_completed
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            LEFT JOIN student_profile p ON p.user_id = u.id
            WHERE s.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()
        if not row:
            return None
        if row["revoked_at"] or is_expired_iso(row["expires_at"]):
            return None
        return _serialize_user(row), row["session_id"], bool(row["onboarding_completed"])


def _unauthorized_response() -> JSONResponse:
    return JSONResponse(
        {"error": "Authentication required. Please sign in to continue.", "code": "UNAUTHORIZED"},
        status_code=401,
    )


async def health(request: Request) -> JSONResponse:
    return JSONResponse({"status": "ok", "service": "ScholarFind AI India API"})


async def public_overview(request: Request) -> JSONResponse:
    """Public landing catalog highlights without exposing any user data."""
    with get_connection() as conn:
        total_schemes = conn.execute("SELECT COUNT(*) FROM scholarships").fetchone()[0]
        verified_schemes = conn.execute(
            "SELECT COUNT(*) FROM scholarships WHERE verified_source = 1"
        ).fetchone()[0]
        featured_rows = conn.execute(
            "SELECT * FROM scholarships WHERE featured = 1 ORDER BY award_amount DESC LIMIT 3"
        ).fetchall()

    featured = [parse_scholarship_row(r, saved=False) for r in featured_rows]
    return JSONResponse(
        {
            "total_schemes": total_schemes,
            "verified_schemes": verified_schemes,
            "featured": [
                {
                    "id": s["id"],
                    "name": s["name"],
                    "provider": s["provider"],
                    "scheme_category": s["scheme_category"],
                    "state_scope": s["state_scope"],
                    "portal_name": s["portal_name"],
                    "award_display": s["award_display"],
                    "deadline": s["deadline"],
                    "description": s["description"],
                }
                for s in featured
            ],
        }
    )


async def auth_signup(request: Request) -> JSONResponse:
    body = await request.json()
    full_name = str(body.get("full_name", "")).strip()
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    confirm_password = str(body.get("confirm_password", ""))
    accept_terms = bool(body.get("accept_terms", False))

    if len(full_name) < 2:
        return JSONResponse({"error": "Please enter your full name."}, status_code=400)
    email_err = validate_email(email)
    if email_err:
        return JSONResponse({"error": email_err}, status_code=400)
    pw_err = validate_password_strength(password)
    if pw_err:
        return JSONResponse({"error": pw_err}, status_code=400)
    if password != confirm_password:
        return JSONResponse({"error": "Passwords do not match."}, status_code=400)
    if not accept_terms:
        return JSONResponse({"error": "Please accept the Terms & Privacy Policy to create an account."}, status_code=400)

    user_id = f"usr-{uuid.uuid4().hex[:12]}"
    now = utc_now_iso()
    pw_hash = hash_password(password)
    require_verify = require_email_verification()

    with get_connection() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            return JSONResponse(
                {"error": "An account with this email already exists. Please sign in instead."},
                status_code=409,
            )

        conn.execute(
            """
            INSERT INTO users (id, full_name, email, password_hash, email_verified, terms_accepted_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, 0, ?, ?, ?)
            """,
            (user_id, full_name, email, pw_hash, now, now, now),
        )
        create_user_workspace(conn, user_id, full_name, email)
        verify_token = _create_auth_token(conn, user_id, "verify_email", VERIFY_EMAIL_TTL_SECONDS)

        base_url = get_app_base_url(request)
        verify_link = f"{base_url}/verify-email?token={verify_token}"
        email_sent = False
        try:
            email_sent = send_auth_email(
                email,
                "Verify your ScholarFind AI account",
                f"Namaste {full_name},\n\nVerify your ScholarFind AI email address by opening this link (valid for 24 hours):\n{verify_link}\n\nIf you did not create this account, you can ignore this message.",
            )
        except Exception:
            email_sent = False

        session_token = None if require_verify else _create_session_for_user(conn, user_id)
        conn.commit()
        user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()

    payload: dict[str, Any] = {
        "user": _serialize_user(user_row),
        "onboarding_completed": False,
        "requires_verification": require_verify,
        "email_sent": email_sent,
        "message": (
            "Account created. Please verify your email address before signing in."
            if require_verify
            else "Account created successfully. Complete your Indian student profile to see eligible scholarships."
        ),
    }
    if not is_production() and not email_sent:
        payload["dev_verification_link"] = f"/verify-email?token={verify_token}"

    resp = JSONResponse(payload, status_code=201)
    if session_token:
        set_session_cookie(resp, session_token, request)
    return resp


async def auth_login(request: Request) -> JSONResponse:
    body = await request.json()
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))

    if not email or not password:
        return JSONResponse({"error": "Email and password are required."}, status_code=400)

    with get_connection() as conn:
        user_row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not user_row or not verify_password(password, user_row["password_hash"]):
            return JSONResponse(
                {"error": "Invalid email or password.", "code": "INVALID_CREDENTIALS"},
                status_code=401,
            )

        if require_email_verification() and not user_row["email_verified"]:
            return JSONResponse(
                {
                    "error": "Please verify your email address before signing in.",
                    "code": "EMAIL_NOT_VERIFIED",
                    "email": user_row["email"],
                },
                status_code=403,
            )

        session_token = _create_session_for_user(conn, user_row["id"])
        profile_row = conn.execute(
            "SELECT onboarding_completed FROM student_profile WHERE user_id = ?",
            (user_row["id"],),
        ).fetchone()
        conn.commit()

    onboarding_completed = bool(profile_row["onboarding_completed"]) if profile_row else False
    resp = JSONResponse(
        {
            "user": _serialize_user(user_row),
            "onboarding_completed": onboarding_completed,
        }
    )
    set_session_cookie(resp, session_token, request)
    return resp


async def auth_logout(request: Request) -> JSONResponse:
    raw_token = extract_session_token(request)
    if raw_token:
        token_hash = hash_token(raw_token)
        with get_connection() as conn:
            conn.execute(
                "UPDATE sessions SET revoked_at = ? WHERE token_hash = ?",
                (utc_now_iso(), token_hash),
            )
            conn.commit()
    resp = JSONResponse({"logged_out": True})
    clear_session_cookie(resp, request)
    return resp


async def auth_logout_all(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    with get_connection() as conn:
        conn.execute(
            "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at = ''",
            (utc_now_iso(), user["id"]),
        )
        conn.commit()
    resp = JSONResponse({"logged_out_all": True})
    clear_session_cookie(resp, request)
    return resp


async def auth_me(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, onboarding_completed = auth
    return JSONResponse({"authenticated": True, "user": user, "onboarding_completed": onboarding_completed})


async def auth_verify_email(request: Request) -> JSONResponse:
    body = await request.json()
    raw_token = str(body.get("token", "")).strip()
    if not raw_token:
        return JSONResponse({"error": "Verification token is required."}, status_code=400)

    decoded = verify_signed_token(raw_token, max_age=VERIFY_EMAIL_TTL_SECONDS)
    if not decoded or decoded.get("typ") != "verify_email":
        return JSONResponse({"error": "Verification link is invalid or has expired."}, status_code=400)

    token_hash = hash_token(raw_token)
    now = utc_now_iso()
    with get_connection() as conn:
        tok_row = conn.execute(
            "SELECT * FROM auth_tokens WHERE token_hash = ? AND token_type = 'verify_email'",
            (token_hash,),
        ).fetchone()
        if not tok_row or tok_row["used_at"] or is_expired_iso(tok_row["expires_at"]):
            return JSONResponse({"error": "Verification link is invalid or has already been used."}, status_code=400)

        user_id = tok_row["user_id"]
        conn.execute("UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?", (now, user_id))
        conn.execute("UPDATE auth_tokens SET used_at = ? WHERE id = ?", (now, tok_row["id"]))
        add_agent_log(
            conn,
            user_id,
            "Eligibility Checked",
            "Verified student email address",
            "Account email verified cleanly.",
            "Completed",
            "Account Security",
        )
        session_token = _create_session_for_user(conn, user_id)
        user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        prof_row = conn.execute(
            "SELECT onboarding_completed FROM student_profile WHERE user_id = ?", (user_id,)
        ).fetchone()
        conn.commit()

    resp = JSONResponse(
        {
            "verified": True,
            "user": _serialize_user(user_row),
            "onboarding_completed": bool(prof_row["onboarding_completed"]) if prof_row else False,
            "message": "Email verified successfully.",
        }
    )
    set_session_cookie(resp, session_token, request)
    return resp


async def auth_resend_verification(request: Request) -> JSONResponse:
    body = await request.json()
    email = str(body.get("email", "")).strip().lower()
    email_err = validate_email(email)
    if email_err:
        return JSONResponse({"error": email_err}, status_code=400)

    dev_link = None
    email_sent = False
    with get_connection() as conn:
        user_row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if user_row and not user_row["email_verified"]:
            verify_token = _create_auth_token(
                conn, user_row["id"], "verify_email", VERIFY_EMAIL_TTL_SECONDS
            )
            conn.commit()
            base_url = get_app_base_url(request)
            full_link = f"{base_url}/verify-email?token={verify_token}"
            try:
                email_sent = send_auth_email(
                    email,
                    "Verify your ScholarFind AI account",
                    f"Namaste {user_row['full_name']},\n\nUse this link to verify your email address:\n{full_link}",
                )
            except Exception:
                email_sent = False
            if not is_production() and not email_sent:
                dev_link = f"/verify-email?token={verify_token}"

    res: dict[str, Any] = {
        "message": "If an unverified account matches that email, a fresh verification link has been issued.",
        "email_sent": email_sent,
    }
    if dev_link:
        res["dev_verification_link"] = dev_link
    return JSONResponse(res)


async def auth_forgot_password(request: Request) -> JSONResponse:
    body = await request.json()
    email = str(body.get("email", "")).strip().lower()
    email_err = validate_email(email)
    if email_err:
        return JSONResponse({"error": email_err}, status_code=400)

    dev_link = None
    email_sent = False
    with get_connection() as conn:
        user_row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if user_row:
            reset_token = _create_auth_token(
                conn, user_row["id"], "reset_password", RESET_PASSWORD_TTL_SECONDS
            )
            conn.commit()
            base_url = get_app_base_url(request)
            full_link = f"{base_url}/reset-password?token={reset_token}"
            try:
                email_sent = send_auth_email(
                    email,
                    "Reset your ScholarFind AI password",
                    f"Namaste {user_row['full_name']},\n\nReset your ScholarFind AI password using this link (expires in 30 minutes):\n{full_link}\n\nIf you did not request a password reset, ignore this email.",
                )
            except Exception:
                email_sent = False
            if not is_production() and not email_sent:
                dev_link = f"/reset-password?token={reset_token}"

    res: dict[str, Any] = {
        "message": "If an account exists for that email address, password reset instructions have been issued.",
        "email_sent": email_sent,
    }
    if dev_link:
        res["dev_reset_link"] = dev_link
    return JSONResponse(res)


async def auth_reset_password(request: Request) -> JSONResponse:
    body = await request.json()
    raw_token = str(body.get("token", "")).strip()
    new_password = str(body.get("password", ""))
    confirm_password = str(body.get("confirm_password", ""))

    if not raw_token:
        return JSONResponse({"error": "Reset token is missing."}, status_code=400)

    pw_err = validate_password_strength(new_password)
    if pw_err:
        return JSONResponse({"error": pw_err}, status_code=400)
    if new_password != confirm_password:
        return JSONResponse({"error": "Passwords do not match."}, status_code=400)

    decoded = verify_signed_token(raw_token, max_age=RESET_PASSWORD_TTL_SECONDS)
    if not decoded or decoded.get("typ") != "reset_password":
        return JSONResponse({"error": "Password reset link is invalid or has expired."}, status_code=400)

    token_hash = hash_token(raw_token)
    now = utc_now_iso()
    with get_connection() as conn:
        tok_row = conn.execute(
            "SELECT * FROM auth_tokens WHERE token_hash = ? AND token_type = 'reset_password'",
            (token_hash,),
        ).fetchone()
        if not tok_row or tok_row["used_at"] or is_expired_iso(tok_row["expires_at"]):
            return JSONResponse({"error": "Password reset link is invalid or already used."}, status_code=400)

        user_id = tok_row["user_id"]
        conn.execute(
            "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
            (hash_password(new_password), now, user_id),
        )
        conn.execute("UPDATE auth_tokens SET used_at = ? WHERE id = ?", (now, tok_row["id"]))
        # Revoke all active sessions after password reset
        conn.execute(
            "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at = ''",
            (now, user_id),
        )
        conn.commit()

    resp = JSONResponse({"reset": True, "message": "Password updated successfully. Please sign in with your new password."})
    clear_session_cookie(resp, request)
    return resp


async def auth_change_password(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, current_session_id, _ = auth
    body = await request.json()
    current_password = str(body.get("current_password", ""))
    new_password = str(body.get("new_password", ""))
    confirm_password = str(body.get("confirm_password", ""))

    pw_err = validate_password_strength(new_password)
    if pw_err:
        return JSONResponse({"error": pw_err}, status_code=400)
    if new_password != confirm_password:
        return JSONResponse({"error": "New passwords do not match."}, status_code=400)

    now = utc_now_iso()
    with get_connection() as conn:
        user_row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
        if not user_row or not verify_password(current_password, user_row["password_hash"]):
            return JSONResponse({"error": "Current password is incorrect."}, status_code=401)
        conn.execute(
            "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
            (hash_password(new_password), now, user["id"]),
        )
        conn.execute(
            "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at = ''",
            (now, user["id"], current_session_id),
        )
        conn.commit()
    return JSONResponse({"changed": True, "message": "Password updated cleanly."})


async def get_profile(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM student_profile WHERE user_id = ?", (user["id"],)
        ).fetchone()
        if not row:
            return JSONResponse({"error": "Profile not found"}, status_code=404)
        data = dict(row)
        data["onboarding_completed"] = bool(data["onboarding_completed"])
        data["certificates_available"] = json.loads(data["certificates_available"])
        return JSONResponse(data)


async def update_profile(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    body = await request.json()
    now = utc_now_iso()

    def _opt_int(val: Any, fallback: int | None) -> int | None:
        if val is None or val == "":
            return None
        return int(val)

    def _opt_float(val: Any, fallback: float | None) -> float | None:
        if val is None or val == "":
            return None
        return float(val)

    with get_connection() as conn:
        current = dict(
            conn.execute("SELECT * FROM student_profile WHERE user_id = ?", (user["id"],)).fetchone()
        )
        certs = body.get("certificates_available", json.loads(current["certificates_available"]))
        updated_fields = {
            "full_name": str(body.get("full_name", current["full_name"])).strip() or current["full_name"],
            "email": current["email"],
            "nationality": str(body.get("nationality", current["nationality"])).strip() or "Indian",
            "state": str(body.get("state", current["state"])).strip(),
            "district": str(body.get("district", current["district"])).strip(),
            "college": str(body.get("college", current["college"])).strip(),
            "institution_type": str(body.get("institution_type", current["institution_type"])).strip(),
            "institution_recognition": str(body.get("institution_recognition", current["institution_recognition"])).strip(),
            "degree_level": str(body.get("degree_level", current["degree_level"])).strip(),
            "course": str(body.get("course", current["course"])).strip(),
            "branch": str(body.get("branch", current["branch"])).strip(),
            "academic_year": _opt_int(body.get("academic_year", current["academic_year"]), current["academic_year"]),
            "semester": str(body.get("semester", current["semester"])).strip(),
            "marks_10th": _opt_float(body.get("marks_10th", current["marks_10th"]), current["marks_10th"]),
            "marks_12th": _opt_float(body.get("marks_12th", current["marks_12th"]), current["marks_12th"]),
            "cgpa": _opt_float(body.get("cgpa", current["cgpa"]), current["cgpa"]),
            "family_income_inr": _opt_int(body.get("family_income_inr", current["family_income_inr"]), current["family_income_inr"]),
            "community_category": str(body.get("community_category", current["community_category"])).strip(),
            "gender": str(body.get("gender", current["gender"])).strip(),
            "disability_status": str(body.get("disability_status", current["disability_status"])).strip(),
            "first_graduate": str(body.get("first_graduate", current["first_graduate"])).strip(),
            "special_category": str(body.get("special_category", current["special_category"])).strip(),
            "achievements": str(body.get("achievements", current["achievements"])).strip(),
        }
        onboarding_done = 1 if _compute_onboarding_completed(updated_fields) else 0

        conn.execute(
            """
            UPDATE student_profile SET
                onboarding_completed = ?,
                full_name = ?,
                nationality = ?,
                state = ?,
                district = ?,
                college = ?,
                institution_type = ?,
                institution_recognition = ?,
                degree_level = ?,
                course = ?,
                branch = ?,
                academic_year = ?,
                semester = ?,
                marks_10th = ?,
                marks_12th = ?,
                cgpa = ?,
                family_income_inr = ?,
                community_category = ?,
                gender = ?,
                disability_status = ?,
                first_graduate = ?,
                special_category = ?,
                certificates_available = ?,
                achievements = ?,
                updated_at = ?
            WHERE user_id = ?
            """,
            (
                onboarding_done,
                updated_fields["full_name"],
                updated_fields["nationality"],
                updated_fields["state"],
                updated_fields["district"],
                updated_fields["college"],
                updated_fields["institution_type"],
                updated_fields["institution_recognition"],
                updated_fields["degree_level"],
                updated_fields["course"],
                updated_fields["branch"],
                updated_fields["academic_year"],
                updated_fields["semester"],
                updated_fields["marks_10th"],
                updated_fields["marks_12th"],
                updated_fields["cgpa"],
                updated_fields["family_income_inr"],
                updated_fields["community_category"],
                updated_fields["gender"],
                updated_fields["disability_status"],
                updated_fields["first_graduate"],
                updated_fields["special_category"],
                json.dumps(certs),
                updated_fields["achievements"],
                now,
                user["id"],
            ),
        )
        conn.execute("UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?", (updated_fields["full_name"], now, user["id"]))
        income_desc = (
            format_inr(updated_fields["family_income_inr"])
            if updated_fields["family_income_inr"] is not None
            else "income unset"
        )
        add_agent_log(
            conn,
            user["id"],
            "Eligibility Checked",
            "Recalculated Indian eligibility matrix after student profile update",
            f"Updated profile ({updated_fields['state'] or 'State unset'}, {updated_fields['course'] or 'Course unset'}, {income_desc}); scheme verdicts refreshed.",
            "Completed",
            "Indian Eligibility Matrix",
        )
        conn.commit()
        row = conn.execute("SELECT * FROM student_profile WHERE user_id = ?", (user["id"],)).fetchone()
        data = dict(row)
        data["onboarding_completed"] = bool(data["onboarding_completed"])
        data["certificates_available"] = json.loads(data["certificates_available"])
        return JSONResponse(data)


async def list_scholarships(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    params = request.query_params
    q = params.get("q", "").strip().lower()
    degree = params.get("degree", "").strip()
    eligibility_filter = params.get("eligibility", "").strip()
    scheme_category = params.get("scheme_category", "").strip()
    state_scope = params.get("state_scope", "").strip()
    verified_only = params.get("verified", "").lower() == "true"
    saved_only = params.get("saved", "").lower() == "true"
    min_award = int(params.get("min_award", "0") or "0")
    sort_by = params.get("sort", "match")

    with get_connection() as conn:
        profile = dict(conn.execute("SELECT * FROM student_profile WHERE user_id = ?", (uid,)).fetchone())
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents WHERE user_id = ?", (uid,)).fetchall()]
        app_map = {
            r["scholarship_id"]: r["status"]
            for r in conn.execute("SELECT scholarship_id, status FROM applications WHERE user_id = ?", (uid,)).fetchall()
        }
        saved_ids = {
            r["scholarship_id"]
            for r in conn.execute("SELECT scholarship_id FROM user_saved_scholarships WHERE user_id = ?", (uid,)).fetchall()
        }
        rows = conn.execute("SELECT * FROM scholarships").fetchall()

    items: list[dict[str, Any]] = []
    for row in rows:
        sch = parse_scholarship_row(row, saved=(row["id"] in saved_ids))
        eval_res = evaluate_scholarship(sch, profile, docs)
        merged = {
            **sch,
            "match_percentage": eval_res["match_percentage"],
            "eligibility_status": eval_res["eligibility_status"],
            "days_until_deadline": eval_res["days_until_deadline"],
            "doc_readiness_percentage": eval_res["doc_readiness_percentage"],
            "application_status": app_map.get(sch["id"], None),
        }

        if q:
            hay = f"{sch['name']} {sch['provider']} {sch['scheme_category']} {sch['state_scope']} {sch['portal_name']} {' '.join(sch['fields'])} {' '.join(sch['courses'])} {sch['description']}".lower()
            if q not in hay:
                continue
        if degree and degree != "All" and degree not in sch["degree_levels"]:
            continue
        if eligibility_filter and eligibility_filter != "All" and merged["eligibility_status"] != eligibility_filter:
            continue
        if scheme_category and scheme_category != "All" and sch["scheme_category"] != scheme_category:
            continue
        if state_scope and state_scope != "All" and sch["state_scope"] != state_scope:
            continue
        if verified_only and not sch["verified_source"]:
            continue
        if saved_only and not sch["saved"]:
            continue
        if sch["award_amount"] < min_award:
            continue

        items.append(merged)

    status_rank = {
        "Eligible": 5,
        "Potentially eligible": 4,
        "More information required": 3,
        "Not eligible": 2,
        "Not verified": 1,
        "Expired": 0,
    }

    if sort_by == "award":
        items.sort(key=lambda x: x["award_amount"], reverse=True)
    elif sort_by == "deadline":
        items.sort(key=lambda x: (x["days_until_deadline"] < 0, x["days_until_deadline"]))
    else:
        items.sort(
            key=lambda x: (status_rank.get(x["eligibility_status"], 0), x["match_percentage"], x["award_amount"]),
            reverse=True,
        )

    return JSONResponse({"items": items, "total": len(items)})


async def toggle_save_scholarship(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]
    sch_id = request.path_params["id"]

    with get_connection() as conn:
        row = conn.execute("SELECT id, name FROM scholarships WHERE id = ?", (sch_id,)).fetchone()
        if not row:
            return JSONResponse({"error": "Scholarship not found"}, status_code=404)
        existing = conn.execute(
            "SELECT 1 FROM user_saved_scholarships WHERE user_id = ? AND scholarship_id = ?",
            (uid, sch_id),
        ).fetchone()
        if existing:
            conn.execute(
                "DELETE FROM user_saved_scholarships WHERE user_id = ? AND scholarship_id = ?",
                (uid, sch_id),
            )
            new_saved = False
        else:
            conn.execute(
                "INSERT INTO user_saved_scholarships (user_id, scholarship_id, created_at) VALUES (?, ?, ?)",
                (uid, sch_id, utc_now_iso()),
            )
            new_saved = True

        add_agent_log(
            conn,
            uid,
            "Scholarship Investigated",
            f"{'Saved to' if new_saved else 'Removed from'} scholarship shortlist",
            f"{row['name']} shortlist status updated.",
            "Completed",
            row["name"],
            sch_id,
        )
        conn.commit()
        return JSONResponse({"id": sch_id, "saved": new_saved})


async def get_eligibility_detail(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]
    sch_id = request.path_params["id"]

    with get_connection() as conn:
        row = conn.execute("SELECT * FROM scholarships WHERE id = ?", (sch_id,)).fetchone()
        if not row:
            return JSONResponse({"error": "Scholarship not found"}, status_code=404)
        profile = dict(conn.execute("SELECT * FROM student_profile WHERE user_id = ?", (uid,)).fetchone())
        profile["onboarding_completed"] = bool(profile["onboarding_completed"])
        profile["certificates_available"] = json.loads(profile["certificates_available"])
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents WHERE user_id = ?", (uid,)).fetchall()]
        is_saved = bool(
            conn.execute(
                "SELECT 1 FROM user_saved_scholarships WHERE user_id = ? AND scholarship_id = ?",
                (uid, sch_id),
            ).fetchone()
        )
        sch = parse_scholarship_row(row, saved=is_saved)
        evaluation = evaluate_scholarship(sch, profile, docs)
        app_row = conn.execute(
            "SELECT id, status, progress FROM applications WHERE user_id = ? AND scholarship_id = ?",
            (uid, sch_id),
        ).fetchone()
        return JSONResponse(
            {
                "scholarship": sch,
                "evaluation": evaluation,
                "profile": profile,
                "application": dict(app_row) if app_row else None,
            }
        )


async def get_dashboard(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    with get_connection() as conn:
        profile = dict(conn.execute("SELECT * FROM student_profile WHERE user_id = ?", (uid,)).fetchone())
        profile["onboarding_completed"] = bool(profile["onboarding_completed"])
        profile["certificates_available"] = json.loads(profile["certificates_available"])
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents WHERE user_id = ?", (uid,)).fetchall()]
        sch_rows = conn.execute("SELECT * FROM scholarships").fetchall()
        saved_ids = {
            r["scholarship_id"]
            for r in conn.execute("SELECT scholarship_id FROM user_saved_scholarships WHERE user_id = ?", (uid,)).fetchall()
        }
        app_rows = conn.execute(
            """
            SELECT a.*, s.name AS scholarship_name, s.provider, s.portal_name, s.official_url, s.award_display, s.award_amount, s.deadline
            FROM applications a
            JOIN scholarships s ON s.id = a.scholarship_id
            WHERE a.user_id = ?
            ORDER BY s.deadline ASC
            """,
            (uid,),
        ).fetchall()
        autopilot = dict(conn.execute("SELECT * FROM autopilot_config WHERE user_id = ?", (uid,)).fetchone())
        recent_logs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM agent_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 5",
                (uid,),
            ).fetchall()
        ]
        pending_tasks_count = conn.execute(
            "SELECT COUNT(*) FROM agent_tasks WHERE user_id = ? AND status = 'awaiting_approval'",
            (uid,),
        ).fetchone()[0]

    evaluated: list[dict[str, Any]] = []
    app_map = {r["scholarship_id"]: r["status"] for r in app_rows}
    eligible_count = 0
    potentially_count = 0
    more_info_count = 0
    ineligible_count = 0
    potential_funding = 0

    for row in sch_rows:
        sch = parse_scholarship_row(row, saved=(row["id"] in saved_ids))
        ev = evaluate_scholarship(sch, profile, docs)
        item = {
            **sch,
            "match_percentage": ev["match_percentage"],
            "eligibility_status": ev["eligibility_status"],
            "days_until_deadline": ev["days_until_deadline"],
            "doc_readiness_percentage": ev["doc_readiness_percentage"],
            "application_status": app_map.get(sch["id"], None),
        }
        evaluated.append(item)
        if ev["eligibility_status"] == "Eligible":
            eligible_count += 1
            potential_funding += sch["award_amount"]
        elif ev["eligibility_status"] == "Potentially eligible":
            potentially_count += 1
            potential_funding += sch["award_amount"]
        elif ev["eligibility_status"] == "More information required":
            more_info_count += 1
        else:
            ineligible_count += 1

    evaluated.sort(
        key=lambda x: (
            x["eligibility_status"] == "Eligible",
            x["eligibility_status"] == "Potentially eligible",
            x["match_percentage"],
            x["award_amount"],
        ),
        reverse=True,
    )
    recommended = [
        x
        for x in evaluated
        if x["eligibility_status"] in ("Eligible", "Potentially eligible")
    ][:4]
    upcoming_deadlines = sorted(
        [
            x
            for x in evaluated
            if x["days_until_deadline"] >= 0
            and x["eligibility_status"] in ("Eligible", "Potentially eligible")
        ],
        key=lambda x: x["days_until_deadline"],
    )[:5]

    verified_docs = sum(1 for d in docs if d["verification_state"] == "Verified")
    pending_docs = sum(1 for d in docs if d["verification_state"] != "Verified")

    alerts: list[dict[str, str]] = []
    if not profile["onboarding_completed"]:
        alerts.append(
            {
                "id": "alert-onboarding",
                "title": "Complete your Indian academic profile",
                "detail": "Add your state, degree, 12th marks, and annual family income in ₹ to unlock accurate eligibility checks.",
                "link": "/profile",
            }
        )
    if pending_docs > 0:
        alerts.append(
            {
                "id": "alert-docs",
                "title": f"{pending_docs} Indian credential awaits review",
                "detail": "Confirm certificate verification status before portal filing.",
                "link": "/vault",
            }
        )
    if pending_tasks_count > 0:
        alerts.append(
            {
                "id": "alert-autopilot",
                "title": f"{pending_tasks_count} Autopilot tasks awaiting approval",
                "detail": "Review prepared Indian portal checklists and shortlisted schemes.",
                "link": "/autopilot",
            }
        )
    urgent = [x for x in upcoming_deadlines if x["days_until_deadline"] <= 20]
    if urgent:
        alerts.append(
            {
                "id": "alert-deadline",
                "title": f"{len(urgent)} eligible Indian scheme closes within 20 days",
                "detail": f"Nearest: {urgent[0]['name']} ({urgent[0]['days_until_deadline']} days left on {urgent[0]['portal_name']}).",
                "link": "/applications",
            }
        )

    apps_formatted = [
        {
            "id": r["id"],
            "scholarship_id": r["scholarship_id"],
            "scholarship_name": r["scholarship_name"],
            "provider": r["provider"],
            "portal_name": r["portal_name"],
            "award_display": r["award_display"],
            "deadline": r["deadline"],
            "status": r["status"],
            "progress": r["progress"],
            "next_action": r["next_action"],
        }
        for r in app_rows
    ]

    return JSONResponse(
        {
            "profile": profile,
            "stats": {
                "discovered": len(evaluated),
                "eligible": eligible_count,
                "potentially_eligible": potentially_count,
                "more_info": more_info_count,
                "ineligible": ineligible_count,
                "applications_in_progress": len(app_rows),
                "total_potential_funding": potential_funding,
            },
            "document_readiness": {
                "total": len(docs),
                "verified": verified_docs,
                "pending": pending_docs,
                "readiness_percentage": round((verified_docs / len(docs)) * 100) if docs else 0,
            },
            "recommended": recommended,
            "upcoming_deadlines": upcoming_deadlines,
            "applications": apps_formatted,
            "autopilot": {
                "active": bool(autopilot["active"]),
                "last_scan_at": autopilot["last_scan_at"],
                "next_scan_at": autopilot["next_scan_at"],
                "pending_tasks": pending_tasks_count,
            },
            "recent_activity": recent_logs,
            "alerts": alerts,
        }
    )


async def list_vault(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    with get_connection() as conn:
        docs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM documents WHERE user_id = ? ORDER BY uploaded_at DESC",
                (uid,),
            ).fetchall()
        ]
        required_rows = conn.execute(
            """
            SELECT DISTINCT s.id, s.name, s.required_docs
            FROM scholarships s
            LEFT JOIN user_saved_scholarships us ON us.scholarship_id = s.id AND us.user_id = ?
            LEFT JOIN applications a ON a.scholarship_id = s.id AND a.user_id = ?
            WHERE us.scholarship_id IS NOT NULL OR a.id IS NOT NULL
            """,
            (uid, uid),
        ).fetchall()

    present_categories = {d["category"] for d in docs}
    missing: list[dict[str, str]] = []
    seen_pairs: set[tuple[str, str]] = set()
    for r in required_rows:
        for cat in json.loads(r["required_docs"]):
            if cat not in present_categories and (cat, r["id"]) not in seen_pairs:
                seen_pairs.add((cat, r["id"]))
                missing.append(
                    {
                        "category": cat,
                        "scholarship_id": r["id"],
                        "scholarship_name": r["name"],
                    }
                )

    return JSONResponse({"documents": docs, "missing": missing})


async def upload_vault_doc(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    content_type = request.headers.get("content-type", "")
    title = ""
    category = "Bonafide Certificate"
    expiry_date = ""
    notes = ""
    file_name = "document.txt"
    file_size = 0
    mime_type = "text/plain"
    content_preview = ""
    stored_path = ""

    user_upload_dir = UPLOAD_DIR / uid
    user_upload_dir.mkdir(parents=True, exist_ok=True)

    if "multipart/form-data" in content_type:
        form = await request.form()
        title = str(form.get("title", "")).strip()
        category = str(form.get("category", "Bonafide Certificate")).strip()
        expiry_date = str(form.get("expiry_date", "")).strip()
        notes = str(form.get("notes", "")).strip()
        upload = form.get("file")
        if upload is not None and hasattr(upload, "read"):
            raw = await upload.read()
            file_name = getattr(upload, "filename", "uploaded_document") or "uploaded_document"
            mime_type = getattr(upload, "content_type", "application/octet-stream") or "application/octet-stream"
            file_size = len(raw)
            safe_name = f"{uuid.uuid4().hex[:8]}_{Path(file_name).name}"
            dest = user_upload_dir / safe_name
            dest.write_bytes(raw)
            stored_path = str(dest)
            if mime_type.startswith("text/") or file_name.lower().endswith((".txt", ".md", ".csv", ".json")):
                content_preview = raw.decode("utf-8", errors="replace")[:2400]
            else:
                content_preview = (
                    f"Protected Indian scholarship file stored privately ({file_name}, {round(file_size / 1024, 1)} KB).\n"
                    f"Category: {category}\n"
                    f"Private user-isolated vault storage — never exposed publicly."
                )
        else:
            content_preview = str(form.get("content_preview", "Private certificate record")).strip()
            file_size = len(content_preview.encode("utf-8"))
    else:
        body = await request.json()
        title = str(body.get("title", "")).strip()
        category = str(body.get("category", "Bonafide Certificate")).strip()
        expiry_date = str(body.get("expiry_date", "")).strip()
        notes = str(body.get("notes", "")).strip()
        file_name = str(body.get("file_name", "document.txt")).strip()
        content_preview = str(body.get("content_preview", "")).strip()
        file_size = int(body.get("file_size", len(content_preview.encode("utf-8"))))

    if not title:
        title = Path(file_name).stem.replace("_", " ").replace("-", " ").title()

    doc_id = f"doc-{uuid.uuid4().hex[:8]}"
    now = utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO documents (
                id, user_id, title, category, file_name, file_size, mime_type,
                content_preview, stored_path, verification_state, expiry_date,
                uploaded_at, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                doc_id,
                uid,
                title,
                category,
                file_name,
                file_size,
                mime_type,
                content_preview,
                stored_path,
                "Pending Review",
                expiry_date,
                now,
                notes or "Stored privately in ScholarFind Vault.",
            ),
        )
        add_agent_log(
            conn,
            uid,
            "Documents Analyzed",
            f"Indexed private Indian vault credential: {title}",
            f"Classified under '{category}' ({file_name}); available for scheme-specific checklists.",
            "Completed",
            "Document Vault",
        )
        conn.commit()
        doc = dict(conn.execute("SELECT * FROM documents WHERE id = ? AND user_id = ?", (doc_id, uid)).fetchone())
        return JSONResponse(doc, status_code=201)


async def update_vault_doc(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]
    doc_id = request.path_params["id"]
    body = await request.json()

    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM documents WHERE id = ? AND user_id = ?", (doc_id, uid)
        ).fetchone()
        if not row:
            return JSONResponse({"error": "Document not found"}, status_code=404)
        cur = dict(row)
        new_state = body.get("verification_state", cur["verification_state"])
        conn.execute(
            """
            UPDATE documents SET
                title = ?,
                category = ?,
                verification_state = ?,
                expiry_date = ?,
                notes = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                body.get("title", cur["title"]),
                body.get("category", cur["category"]),
                new_state,
                body.get("expiry_date", cur["expiry_date"]),
                body.get("notes", cur["notes"]),
                doc_id,
                uid,
            ),
        )
        add_agent_log(
            conn,
            uid,
            "Documents Analyzed",
            f"Updated credential status to {new_state}",
            f"'{body.get('title', cur['title'])}' marked {new_state}.",
            "Completed",
            "Document Vault",
        )
        conn.commit()
        updated = dict(
            conn.execute("SELECT * FROM documents WHERE id = ? AND user_id = ?", (doc_id, uid)).fetchone()
        )
        return JSONResponse(updated)


async def delete_vault_doc(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]
    doc_id = request.path_params["id"]

    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM documents WHERE id = ? AND user_id = ?", (doc_id, uid)
        ).fetchone()
        if not row:
            return JSONResponse({"error": "Document not found"}, status_code=404)
        stored_path = row["stored_path"]
        conn.execute("DELETE FROM documents WHERE id = ? AND user_id = ?", (doc_id, uid))
        add_agent_log(
            conn,
            uid,
            "Documents Analyzed",
            f"Removed document from private vault: {row['title']}",
            f"Deleted {row['file_name']}.",
            "Completed",
            "Document Vault",
        )
        conn.commit()
    if stored_path and Path(stored_path).exists():
        try:
            Path(stored_path).unlink()
        except OSError:
            pass
    return JSONResponse({"deleted": doc_id})


async def list_applications(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    with get_connection() as conn:
        profile = dict(conn.execute("SELECT * FROM student_profile WHERE user_id = ?", (uid,)).fetchone())
        rows = conn.execute(
            """
            SELECT a.*, s.name AS scholarship_name, s.provider, s.scheme_category, s.state_scope,
                   s.portal_name, s.official_url, s.submission_mode,
                   s.award_display, s.award_amount, s.deadline, s.verified_source
            FROM applications a
            JOIN scholarships s ON s.id = a.scholarship_id
            WHERE a.user_id = ?
            ORDER BY s.deadline ASC
            """,
            (uid,),
        ).fetchall()

    items = []
    for r in rows:
        item = dict(r)
        item["verified_source"] = bool(item["verified_source"])
        item["checklist"] = json.loads(item.pop("checklist_json"))
        item["timeline"] = json.loads(item.pop("timeline_json"))
        income_disp = format_inr(profile["family_income_inr"]) if profile.get("family_income_inr") is not None else "Not set"
        marks_10 = f"{profile['marks_10th']}%" if profile.get("marks_10th") is not None else "Not set"
        marks_12 = f"{profile['marks_12th']}%" if profile.get("marks_12th") is not None else "Not set"
        cgpa_disp = f"{profile['cgpa']}" if profile.get("cgpa") is not None else "Not set"
        item["fillable_summary"] = {
            "Applicant Name": profile["full_name"],
            "Nationality / State": f"{profile['nationality']} · {profile['state'] or 'State unset'} ({profile['district'] or 'District unset'})",
            "Institution": profile["college"] or "Not set",
            "Course & Year": f"{profile['degree_level'] or 'Degree unset'} — {profile['course'] or 'Course unset'} ({profile['branch'] or 'Branch unset'}), Year {profile['academic_year'] or '—'} ({profile['semester'] or '—'})",
            "Academic Marks": f"10th: {marks_10} · 12th: {marks_12} · CGPA: {cgpa_disp}",
            "Annual Family Income": income_disp,
            "Category / First Graduate": f"{profile['community_category'] or 'Not specified'} · First Graduate: {profile['first_graduate'] or 'Not specified'}",
        }
        items.append(item)
    return JSONResponse({"applications": items})


async def create_application(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    body = await request.json()
    sch_id = body.get("scholarship_id", "")
    with get_connection() as conn:
        sch_row = conn.execute("SELECT * FROM scholarships WHERE id = ?", (sch_id,)).fetchone()
        if not sch_row:
            return JSONResponse({"error": "Scholarship not found"}, status_code=404)
        existing = conn.execute(
            "SELECT id FROM applications WHERE user_id = ? AND scholarship_id = ?",
            (uid, sch_id),
        ).fetchone()
        if existing:
            return JSONResponse({"error": "Application already tracked", "id": existing["id"]}, status_code=409)

        sch = parse_scholarship_row(sch_row)
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents WHERE user_id = ?", (uid,)).fetchall()]
        doc_cats = {d["category"] for d in docs if d["verification_state"] == "Verified"}

        checklist = [
            {"id": "chk-elig", "label": "Confirm scheme eligibility rules", "category": "Eligibility", "completed": True}
        ]
        for idx, cat in enumerate(sch["required_docs"], start=1):
            checklist.append(
                {
                    "id": f"chk-doc-{idx}",
                    "label": f"Prepare {cat}",
                    "category": cat,
                    "completed": cat in doc_cats,
                }
            )
        checklist.append(
            {
                "id": "chk-submit",
                "label": f"Submit manually on {sch['portal_name']} & save Application ID",
                "category": "Manual Submission",
                "completed": False,
            }
        )

        completed_cnt = sum(1 for c in checklist if c["completed"])
        progress = round((completed_cnt / len(checklist)) * 100)
        now = utc_now_iso()
        app_id = f"app-{uuid.uuid4().hex[:8]}"
        timeline = [
            {"stage": "Scheme Verified", "date": now[:10], "status": "completed", "detail": f"Tracked {sch['name']} ({sch['portal_name']})."},
            {"stage": "Checklist Prepared", "date": now[:10], "status": "current", "detail": f"{completed_cnt}/{len(checklist)} Indian document items ready."},
            {"stage": "Manual Portal Submission", "date": sch["deadline"], "status": "upcoming", "detail": sch["submission_mode"]},
        ]

        conn.execute(
            """
            INSERT INTO applications (
                id, user_id, scholarship_id, status, progress, portal_reference, submitted_at,
                next_action, notes, checklist_json, timeline_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                app_id,
                uid,
                sch_id,
                "Drafting",
                progress,
                "",
                "",
                f"Complete missing documents and submit manually on {sch['portal_name']}",
                sch["submission_mode"],
                json.dumps(checklist),
                json.dumps(timeline),
                now,
            ),
        )
        add_agent_log(
            conn,
            uid,
            "Application Prepared",
            f"Prepared manual checklist for {sch['name']}",
            f"Generated {len(checklist)}-step checklist for {sch['portal_name']} ({progress}% ready).",
            "Completed",
            sch["name"],
            sch_id,
        )
        conn.commit()
    return JSONResponse({"id": app_id, "status": "Drafting", "progress": progress}, status_code=201)


async def update_application(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    app_id = request.path_params["id"]
    body = await request.json()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT a.*, s.name AS scholarship_name, s.portal_name, s.deadline
            FROM applications a
            JOIN scholarships s ON s.id = a.scholarship_id
            WHERE a.id = ? AND a.user_id = ?
            """,
            (app_id, uid),
        ).fetchone()
        if not row:
            return JSONResponse({"error": "Application not found"}, status_code=404)

        cur = dict(row)
        checklist = body.get("checklist", json.loads(cur["checklist_json"]))
        status = body.get("status", cur["status"])
        portal_reference = body.get("portal_reference", cur["portal_reference"]).strip()
        next_action = body.get("next_action", cur["next_action"])
        notes = body.get("notes", cur["notes"])
        submitted_at = cur["submitted_at"]

        if status == "Submitted (Verified Manually)" and not body.get("manual_confirmed", False) and not cur["submitted_at"]:
            return JSONResponse(
                {"error": "Manual confirmation required: confirm you submitted on the official portal and enter your Application Reference ID."},
                status_code=400,
            )

        completed_cnt = sum(1 for c in checklist if c.get("completed"))
        progress = round((completed_cnt / max(len(checklist), 1)) * 100)
        timeline = json.loads(cur["timeline_json"])
        now = utc_now_iso()

        if status == "Submitted (Verified Manually)":
            if not submitted_at:
                submitted_at = now[:10]
            progress = 100
            for item in checklist:
                item["completed"] = True
            for step in timeline:
                step["status"] = "completed"
            next_action = f"Track institute/nodal officer verification on {cur['portal_name']}"
        elif status == "Awarded":
            progress = 100
            for step in timeline:
                step["status"] = "completed"
            next_action = "Confirm PFMS / bank disbursement credit"

        conn.execute(
            """
            UPDATE applications SET
                status = ?,
                progress = ?,
                portal_reference = ?,
                submitted_at = ?,
                next_action = ?,
                notes = ?,
                checklist_json = ?,
                timeline_json = ?,
                updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                status,
                progress,
                portal_reference,
                submitted_at,
                next_action,
                notes,
                json.dumps(checklist),
                json.dumps(timeline),
                now,
                app_id,
                uid,
            ),
        )
        add_agent_log(
            conn,
            uid,
            "Application Prepared",
            f"Updated {cur['scholarship_name']} to {status} ({progress}%)",
            f"Checklist: {completed_cnt}/{len(checklist)} done." + (f" Ref: {portal_reference}" if portal_reference else ""),
            "Completed",
            cur["scholarship_name"],
            cur["scholarship_id"],
        )
        conn.commit()
    return JSONResponse(
        {
            "id": app_id,
            "status": status,
            "progress": progress,
            "portal_reference": portal_reference,
            "submitted_at": submitted_at,
        }
    )


async def delete_application(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    app_id = request.path_params["id"]
    with get_connection() as conn:
        row = conn.execute(
            "SELECT id FROM applications WHERE id = ? AND user_id = ?", (app_id, uid)
        ).fetchone()
        if not row:
            return JSONResponse({"error": "Application not found"}, status_code=404)
        conn.execute("DELETE FROM applications WHERE id = ? AND user_id = ?", (app_id, uid))
        conn.commit()
    return JSONResponse({"deleted": app_id})


async def get_autopilot(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    with get_connection() as conn:
        cfg = dict(conn.execute("SELECT * FROM autopilot_config WHERE user_id = ?", (uid,)).fetchone())
        cfg["active"] = bool(cfg["active"])
        cfg["auto_discovery"] = bool(cfg["auto_discovery"])
        cfg["auto_eligibility"] = bool(cfg["auto_eligibility"])
        cfg["auto_doc_check"] = bool(cfg["auto_doc_check"])
        cfg["auto_prepare_checklist"] = bool(cfg["auto_prepare_checklist"])
        cfg["target_degrees"] = json.loads(cfg["target_degrees"])
        cfg["preferred_sources"] = json.loads(cfg["preferred_sources"])

        tasks = []
        for t in conn.execute(
            "SELECT * FROM agent_tasks WHERE user_id = ? ORDER BY created_at DESC",
            (uid,),
        ).fetchall():
            item = dict(t)
            item["payload"] = json.loads(item.pop("payload_json"))
            tasks.append(item)

        logs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM agent_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
                (uid,),
            ).fetchall()
        ]
    return JSONResponse({"config": cfg, "tasks": tasks, "logs": logs})


async def update_autopilot(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    body = await request.json()
    with get_connection() as conn:
        cur = dict(conn.execute("SELECT * FROM autopilot_config WHERE user_id = ?", (uid,)).fetchone())
        active = int(body.get("active", cur["active"]))
        conn.execute(
            """
            UPDATE autopilot_config SET
                active = ?,
                min_award = ?,
                target_degrees = ?,
                preferred_sources = ?,
                auto_discovery = ?,
                auto_eligibility = ?,
                auto_doc_check = ?,
                auto_prepare_checklist = ?,
                deadline_alert_days = ?,
                scan_cadence = ?
            WHERE user_id = ?
            """,
            (
                active,
                int(body.get("min_award", cur["min_award"])),
                json.dumps(body.get("target_degrees", json.loads(cur["target_degrees"]))),
                json.dumps(body.get("preferred_sources", json.loads(cur["preferred_sources"]))),
                int(body.get("auto_discovery", cur["auto_discovery"])),
                int(body.get("auto_eligibility", cur["auto_eligibility"])),
                int(body.get("auto_doc_check", cur["auto_doc_check"])),
                int(body.get("auto_prepare_checklist", cur["auto_prepare_checklist"])),
                int(body.get("deadline_alert_days", cur["deadline_alert_days"])),
                body.get("scan_cadence", cur["scan_cadence"]),
                uid,
            ),
        )
        add_agent_log(
            conn,
            uid,
            "Autopilot Scan",
            f"Autopilot configuration {'activated' if active else 'paused'}",
            f"Cadence: {body.get('scan_cadence', cur['scan_cadence'])}; minimum award {format_inr(int(body.get('min_award', cur['min_award'])))}.",
            "Completed",
            "Autopilot Control",
        )
        conn.commit()
    return await get_autopilot(request)


async def trigger_autopilot_scan(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    with get_connection() as conn:
        result = run_autopilot_scan(conn, user["id"])
    return JSONResponse(result)


async def approve_task(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    task_id = request.path_params["id"]
    now = utc_now_iso()
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM agent_tasks WHERE id = ? AND user_id = ?", (task_id, uid)
        ).fetchone()
        if not row:
            return JSONResponse({"error": "Task not found"}, status_code=404)
        payload = json.loads(row["payload_json"])
        action = payload.get("action")
        sch_id = payload.get("scholarship_id", row["scholarship_id"])

        if action == "create_application" and sch_id:
            existing = conn.execute(
                "SELECT id FROM applications WHERE user_id = ? AND scholarship_id = ?",
                (uid, sch_id),
            ).fetchone()
            if not existing:
                sch_row = conn.execute("SELECT * FROM scholarships WHERE id = ?", (sch_id,)).fetchone()
                if sch_row:
                    sch = parse_scholarship_row(sch_row)
                    docs = [dict(r) for r in conn.execute("SELECT * FROM documents WHERE user_id = ?", (uid,)).fetchall()]
                    doc_cats = {d["category"] for d in docs if d["verification_state"] == "Verified"}
                    checklist = [
                        {"id": "chk-elig", "label": "Confirm eligibility rules", "category": "Eligibility", "completed": True}
                    ] + [
                        {
                            "id": f"chk-doc-{idx}",
                            "label": f"Prepare {cat}",
                            "category": cat,
                            "completed": cat in doc_cats,
                        }
                        for idx, cat in enumerate(sch["required_docs"], start=1)
                    ] + [
                        {"id": "chk-submit", "label": f"Submit manually on {sch['portal_name']}", "category": "Manual Submission", "completed": False}
                    ]
                    completed_cnt = sum(1 for c in checklist if c["completed"])
                    progress = round((completed_cnt / len(checklist)) * 100)
                    timeline = [
                        {"stage": "Autopilot Matched", "date": now[:10], "status": "completed", "detail": "Prepared by India Autopilot scan."},
                        {"stage": "Checklist Ready", "date": now[:10], "status": "current", "detail": f"Approved by student for {sch['portal_name']}."},
                        {"stage": "Manual Portal Submission", "date": sch["deadline"], "status": "upcoming", "detail": sch["submission_mode"]},
                    ]
                    conn.execute(
                        """
                        INSERT INTO applications (
                            id, user_id, scholarship_id, status, progress, portal_reference, submitted_at,
                            next_action, notes, checklist_json, timeline_json, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            f"app-{uuid.uuid4().hex[:8]}",
                            uid,
                            sch_id,
                            "Drafting",
                            progress,
                            "",
                            "",
                            f"Review checklist and submit manually on {sch['portal_name']}",
                            sch["submission_mode"],
                            json.dumps(checklist),
                            json.dumps(timeline),
                            now,
                        ),
                    )
        elif action == "save_scholarship" and sch_id:
            conn.execute(
                "INSERT OR IGNORE INTO user_saved_scholarships (user_id, scholarship_id, created_at) VALUES (?, ?, ?)",
                (uid, sch_id, now),
            )
        elif action == "verify_document" and payload.get("document_id"):
            conn.execute(
                "UPDATE documents SET verification_state = 'Verified', notes = 'Verified by student.' WHERE id = ? AND user_id = ?",
                (payload["document_id"], uid),
            )

        conn.execute(
            "UPDATE agent_tasks SET status = 'completed', resolved_at = ? WHERE id = ? AND user_id = ?",
            (now, task_id, uid),
        )
        add_agent_log(
            conn,
            uid,
            "Task Completed",
            f"Approved & prepared: {row['title']}",
            row["description"],
            "Completed",
            row["title"],
            sch_id,
        )
        conn.commit()
    return JSONResponse({"id": task_id, "status": "completed"})


async def dismiss_task(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    task_id = request.path_params["id"]
    now = utc_now_iso()
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM agent_tasks WHERE id = ? AND user_id = ?", (task_id, uid)
        ).fetchone()
        if not row:
            return JSONResponse({"error": "Task not found"}, status_code=404)
        conn.execute(
            "UPDATE agent_tasks SET status = 'dismissed', resolved_at = ? WHERE id = ? AND user_id = ?",
            (now, task_id, uid),
        )
        add_agent_log(
            conn,
            uid,
            "Task Completed",
            f"Dismissed agent recommendation: {row['title']}",
            "Dismissed by student.",
            "Completed",
            row["title"],
            row["scholarship_id"],
        )
        conn.commit()
    return JSONResponse({"id": task_id, "status": "dismissed"})


async def list_activity(request: Request) -> JSONResponse:
    auth = _authenticate_request(request)
    if not auth:
        return _unauthorized_response()
    user, _, _ = auth
    uid = user["id"]

    action_type = request.query_params.get("action_type", "").strip()
    status = request.query_params.get("status", "").strip()
    query = "SELECT * FROM agent_logs WHERE user_id = ?"
    args: list[Any] = [uid]
    if action_type and action_type != "All":
        query += " AND action_type = ?"
        args.append(action_type)
    if status and status != "All":
        query += " AND execution_status = ?"
        args.append(status)
    query += " ORDER BY created_at DESC LIMIT 100"

    with get_connection() as conn:
        logs = [dict(r) for r in conn.execute(query, args).fetchall()]
    return JSONResponse({"logs": logs})


routes = [
    Route("/api/health", health, methods=["GET"]),
    Route("/api/public/overview", public_overview, methods=["GET"]),
    Route("/api/auth/signup", auth_signup, methods=["POST"]),
    Route("/api/auth/login", auth_login, methods=["POST"]),
    Route("/api/auth/logout", auth_logout, methods=["POST"]),
    Route("/api/auth/logout-all", auth_logout_all, methods=["POST"]),
    Route("/api/auth/me", auth_me, methods=["GET"]),
    Route("/api/auth/verify-email", auth_verify_email, methods=["POST"]),
    Route("/api/auth/resend-verification", auth_resend_verification, methods=["POST"]),
    Route("/api/auth/forgot-password", auth_forgot_password, methods=["POST"]),
    Route("/api/auth/reset-password", auth_reset_password, methods=["POST"]),
    Route("/api/auth/change-password", auth_change_password, methods=["POST"]),
    Route("/api/dashboard", get_dashboard, methods=["GET"]),
    Route("/api/profile", get_profile, methods=["GET"]),
    Route("/api/profile", update_profile, methods=["PUT"]),
    Route("/api/scholarships", list_scholarships, methods=["GET"]),
    Route("/api/scholarships/{id}/toggle-save", toggle_save_scholarship, methods=["POST"]),
    Route("/api/eligibility/{id}", get_eligibility_detail, methods=["GET"]),
    Route("/api/vault", list_vault, methods=["GET"]),
    Route("/api/vault/upload", upload_vault_doc, methods=["POST"]),
    Route("/api/vault/{id}", update_vault_doc, methods=["PATCH"]),
    Route("/api/vault/{id}", delete_vault_doc, methods=["DELETE"]),
    Route("/api/applications", list_applications, methods=["GET"]),
    Route("/api/applications", create_application, methods=["POST"]),
    Route("/api/applications/{id}", update_application, methods=["PATCH"]),
    Route("/api/applications/{id}", delete_application, methods=["DELETE"]),
    Route("/api/autopilot", get_autopilot, methods=["GET"]),
    Route("/api/autopilot", update_autopilot, methods=["PUT"]),
    Route("/api/autopilot/scan", trigger_autopilot_scan, methods=["POST"]),
    Route("/api/autopilot/tasks/{id}/approve", approve_task, methods=["POST"]),
    Route("/api/autopilot/tasks/{id}/dismiss", dismiss_task, methods=["POST"]),
    Route("/api/activity", list_activity, methods=["GET"]),
]

DIST_DIR = BASE_DIR.parent / "frontend" / "dist"


async def spa_fallback(request: Request) -> FileResponse | JSONResponse:
    index_file = DIST_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return JSONResponse({"message": "ScholarFind AI India API running. Frontend build not found at frontend/dist."})


if DIST_DIR.exists() and (DIST_DIR / "assets").exists():
    routes.append(Mount("/assets", StaticFiles(directory=str(DIST_DIR / "assets")), name="assets"))
    routes.append(Route("/", spa_fallback, methods=["GET"]))
    routes.append(Route("/{full_path:path}", spa_fallback, methods=["GET"]))

cors_env = os.environ.get("CORS_ORIGINS", "").strip()
allowed_origins = (
    [o.strip() for o in cors_env.split(",") if o.strip()]
    if cors_env
    else ["http://127.0.0.1:5173", "http://localhost:5173", "http://127.0.0.1:8000", "http://localhost:8000"]
)

app = Starlette(debug=False, routes=routes)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="info")
