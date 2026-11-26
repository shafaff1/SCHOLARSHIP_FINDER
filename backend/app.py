from __future__ import annotations

import json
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

from db import BASE_DIR, UPLOAD_DIR, get_connection, init_db, utc_now_iso
from engine import (
    add_agent_log,
    evaluate_scholarship,
    format_inr,
    parse_scholarship_row,
    run_autopilot_scan,
)

init_db()


async def health(request: Request) -> JSONResponse:
    return JSONResponse({"status": "ok", "service": "ScholarFind AI India API"})


async def get_profile(request: Request) -> JSONResponse:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM student_profile WHERE id = 1").fetchone()
        data = dict(row)
        data["certificates_available"] = json.loads(data["certificates_available"])
        return JSONResponse(data)


async def update_profile(request: Request) -> JSONResponse:
    body = await request.json()
    now = utc_now_iso()
    with get_connection() as conn:
        current = dict(conn.execute("SELECT * FROM student_profile WHERE id = 1").fetchone())
        certs = body.get("certificates_available", json.loads(current["certificates_available"]))
        conn.execute(
            """
            UPDATE student_profile SET
                full_name = ?,
                email = ?,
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
            WHERE id = 1
            """,
            (
                body.get("full_name", current["full_name"]),
                body.get("email", current["email"]),
                body.get("nationality", current["nationality"]),
                body.get("state", current["state"]),
                body.get("district", current["district"]),
                body.get("college", current["college"]),
                body.get("institution_type", current["institution_type"]),
                body.get("institution_recognition", current["institution_recognition"]),
                body.get("degree_level", current["degree_level"]),
                body.get("course", current["course"]),
                body.get("branch", current["branch"]),
                int(body.get("academic_year", current["academic_year"])),
                body.get("semester", current["semester"]),
                float(body.get("marks_10th", current["marks_10th"])),
                float(body.get("marks_12th", current["marks_12th"])),
                float(body.get("cgpa", current["cgpa"])),
                int(body.get("family_income_inr", current["family_income_inr"])),
                body.get("community_category", current["community_category"]),
                body.get("gender", current["gender"]),
                body.get("disability_status", current["disability_status"]),
                body.get("first_graduate", current["first_graduate"]),
                body.get("special_category", current["special_category"]),
                json.dumps(certs),
                body.get("achievements", current["achievements"]),
                now,
            ),
        )
        add_agent_log(
            conn,
            "Eligibility Checked",
            "Recalculated Indian eligibility matrix after student profile update",
            f"Updated profile ({body.get('state', current['state'])}, {body.get('course', current['course'])}, {format_inr(int(body.get('family_income_inr', current['family_income_inr'])))}); all scheme verdicts refreshed.",
            "Completed",
            "Indian Eligibility Matrix",
        )
        conn.commit()
        row = conn.execute("SELECT * FROM student_profile WHERE id = 1").fetchone()
        data = dict(row)
        data["certificates_available"] = json.loads(data["certificates_available"])
        return JSONResponse(data)


async def list_scholarships(request: Request) -> JSONResponse:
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
        profile = dict(conn.execute("SELECT * FROM student_profile WHERE id = 1").fetchone())
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents").fetchall()]
        app_map = {
            r["scholarship_id"]: r["status"]
            for r in conn.execute("SELECT scholarship_id, status FROM applications").fetchall()
        }
        rows = conn.execute("SELECT * FROM scholarships").fetchall()

    items: list[dict[str, Any]] = []
    for row in rows:
        sch = parse_scholarship_row(row)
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
    sch_id = request.path_params["id"]
    with get_connection() as conn:
        row = conn.execute("SELECT id, name, saved FROM scholarships WHERE id = ?", (sch_id,)).fetchone()
        if not row:
            return JSONResponse({"error": "Scholarship not found"}, status_code=404)
        new_saved = 0 if row["saved"] else 1
        conn.execute("UPDATE scholarships SET saved = ? WHERE id = ?", (new_saved, sch_id))
        add_agent_log(
            conn,
            "Scholarship Investigated",
            f"{'Saved to' if new_saved else 'Removed from'} scholarship shortlist",
            f"{row['name']} shortlist status updated.",
            "Completed",
            row["name"],
            sch_id,
        )
        conn.commit()
        return JSONResponse({"id": sch_id, "saved": bool(new_saved)})


async def get_eligibility_detail(request: Request) -> JSONResponse:
    sch_id = request.path_params["id"]
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM scholarships WHERE id = ?", (sch_id,)).fetchone()
        if not row:
            return JSONResponse({"error": "Scholarship not found"}, status_code=404)
        profile = dict(conn.execute("SELECT * FROM student_profile WHERE id = 1").fetchone())
        profile["certificates_available"] = json.loads(profile["certificates_available"])
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents").fetchall()]
        sch = parse_scholarship_row(row)
        evaluation = evaluate_scholarship(sch, profile, docs)
        app_row = conn.execute(
            "SELECT id, status, progress FROM applications WHERE scholarship_id = ?", (sch_id,)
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
    with get_connection() as conn:
        profile = dict(conn.execute("SELECT * FROM student_profile WHERE id = 1").fetchone())
        profile["certificates_available"] = json.loads(profile["certificates_available"])
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents").fetchall()]
        sch_rows = conn.execute("SELECT * FROM scholarships").fetchall()
        app_rows = conn.execute(
            """
            SELECT a.*, s.name AS scholarship_name, s.provider, s.portal_name, s.official_url, s.award_display, s.award_amount, s.deadline
            FROM applications a
            JOIN scholarships s ON s.id = a.scholarship_id
            ORDER BY s.deadline ASC
            """
        ).fetchall()
        autopilot = dict(conn.execute("SELECT * FROM autopilot_config WHERE id = 1").fetchone())
        recent_logs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM agent_logs ORDER BY created_at DESC LIMIT 5"
            ).fetchall()
        ]
        pending_tasks_count = conn.execute(
            "SELECT COUNT(*) FROM agent_tasks WHERE status = 'awaiting_approval'"
        ).fetchone()[0]

    evaluated: list[dict[str, Any]] = []
    app_map = {r["scholarship_id"]: r["status"] for r in app_rows}
    eligible_count = 0
    potentially_count = 0
    more_info_count = 0
    ineligible_count = 0
    potential_funding = 0

    for row in sch_rows:
        sch = parse_scholarship_row(row)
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
    if pending_docs > 0:
        alerts.append(
            {
                "id": "alert-docs",
                "title": f"{pending_docs} Indian credential awaits review",
                "detail": "Confirm Bank Passbook NPCI / DBT Aadhaar seeding before NSP or TN SSP filing.",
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
                "readiness_percentage": round((verified_docs / max(len(docs), 1)) * 100),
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
    with get_connection() as conn:
        docs = [
            dict(r)
            for r in conn.execute("SELECT * FROM documents ORDER BY uploaded_at DESC").fetchall()
        ]
        required_rows = conn.execute(
            """
            SELECT s.id, s.name, s.required_docs
            FROM scholarships s
            LEFT JOIN applications a ON a.scholarship_id = s.id
            WHERE s.saved = 1 OR a.id IS NOT NULL
            """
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
            dest = UPLOAD_DIR / safe_name
            dest.write_bytes(raw)
            stored_path = str(dest)
            if mime_type.startswith("text/") or file_name.lower().endswith((".txt", ".md", ".csv", ".json")):
                content_preview = raw.decode("utf-8", errors="replace")[:2400]
            else:
                content_preview = (
                    f"Protected Indian scholarship file stored privately ({file_name}, {round(file_size / 1024, 1)} KB).\n"
                    f"Category: {category}\n"
                    f"Private local vault storage — never exposed publicly."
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
                id, title, category, file_name, file_size, mime_type,
                content_preview, stored_path, verification_state, expiry_date,
                uploaded_at, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                doc_id,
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
            "Documents Analyzed",
            f"Indexed private Indian vault credential: {title}",
            f"Classified under '{category}' ({file_name}); available for scheme-specific checklists.",
            "Completed",
            "Document Vault",
        )
        conn.commit()
        doc = dict(conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone())
        return JSONResponse(doc, status_code=201)


async def update_vault_doc(request: Request) -> JSONResponse:
    doc_id = request.path_params["id"]
    body = await request.json()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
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
            WHERE id = ?
            """,
            (
                body.get("title", cur["title"]),
                body.get("category", cur["category"]),
                new_state,
                body.get("expiry_date", cur["expiry_date"]),
                body.get("notes", cur["notes"]),
                doc_id,
            ),
        )
        add_agent_log(
            conn,
            "Documents Analyzed",
            f"Updated credential status to {new_state}",
            f"'{body.get('title', cur['title'])}' marked {new_state}.",
            "Completed",
            "Document Vault",
        )
        conn.commit()
        updated = dict(conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone())
        return JSONResponse(updated)


async def delete_vault_doc(request: Request) -> JSONResponse:
    doc_id = request.path_params["id"]
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
        if not row:
            return JSONResponse({"error": "Document not found"}, status_code=404)
        conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
        add_agent_log(
            conn,
            "Documents Analyzed",
            f"Removed document from private vault: {row['title']}",
            f"Deleted {row['file_name']}.",
            "Completed",
            "Document Vault",
        )
        conn.commit()
    return JSONResponse({"deleted": doc_id})


async def list_applications(request: Request) -> JSONResponse:
    with get_connection() as conn:
        profile = dict(conn.execute("SELECT * FROM student_profile WHERE id = 1").fetchone())
        rows = conn.execute(
            """
            SELECT a.*, s.name AS scholarship_name, s.provider, s.scheme_category, s.state_scope,
                   s.portal_name, s.official_url, s.submission_mode,
                   s.award_display, s.award_amount, s.deadline, s.verified_source
            FROM applications a
            JOIN scholarships s ON s.id = a.scholarship_id
            ORDER BY s.deadline ASC
            """
        ).fetchall()
    items = []
    for r in rows:
        item = dict(r)
        item["verified_source"] = bool(item["verified_source"])
        item["checklist"] = json.loads(item.pop("checklist_json"))
        item["timeline"] = json.loads(item.pop("timeline_json"))
        item["fillable_summary"] = {
            "Applicant Name": profile["full_name"],
            "Nationality / State": f"{profile['nationality']} · {profile['state']} ({profile['district']})",
            "Institution": profile["college"],
            "Course & Year": f"{profile['degree_level']} — {profile['course']} ({profile['branch']}), Year {profile['academic_year']} ({profile['semester']})",
            "Academic Marks": f"10th: {profile['marks_10th']}% · 12th: {profile['marks_12th']}% · CGPA: {profile['cgpa']}",
            "Annual Family Income": format_inr(profile["family_income_inr"]),
            "Category / First Graduate": f"{profile['community_category']} · First Graduate: {profile['first_graduate'] or 'Not specified'}",
        }
        items.append(item)
    return JSONResponse({"applications": items})


async def create_application(request: Request) -> JSONResponse:
    body = await request.json()
    sch_id = body.get("scholarship_id", "")
    with get_connection() as conn:
        sch_row = conn.execute("SELECT * FROM scholarships WHERE id = ?", (sch_id,)).fetchone()
        if not sch_row:
            return JSONResponse({"error": "Scholarship not found"}, status_code=404)
        existing = conn.execute(
            "SELECT id FROM applications WHERE scholarship_id = ?", (sch_id,)
        ).fetchone()
        if existing:
            return JSONResponse({"error": "Application already tracked", "id": existing["id"]}, status_code=409)

        sch = parse_scholarship_row(sch_row)
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents").fetchall()]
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
                id, scholarship_id, status, progress, portal_reference, submitted_at,
                next_action, notes, checklist_json, timeline_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                app_id,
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
    app_id = request.path_params["id"]
    body = await request.json()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT a.*, s.name AS scholarship_name, s.portal_name, s.deadline
            FROM applications a
            JOIN scholarships s ON s.id = a.scholarship_id
            WHERE a.id = ?
            """,
            (app_id,),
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

        # Never mark as submitted unless user confirmed manual portal submission (with reference or explicit confirmation)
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
            WHERE id = ?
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
            ),
        )
        add_agent_log(
            conn,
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
    app_id = request.path_params["id"]
    with get_connection() as conn:
        row = conn.execute("SELECT id FROM applications WHERE id = ?", (app_id,)).fetchone()
        if not row:
            return JSONResponse({"error": "Application not found"}, status_code=404)
        conn.execute("DELETE FROM applications WHERE id = ?", (app_id,))
        conn.commit()
    return JSONResponse({"deleted": app_id})


async def get_autopilot(request: Request) -> JSONResponse:
    with get_connection() as conn:
        cfg = dict(conn.execute("SELECT * FROM autopilot_config WHERE id = 1").fetchone())
        cfg["active"] = bool(cfg["active"])
        cfg["auto_discovery"] = bool(cfg["auto_discovery"])
        cfg["auto_eligibility"] = bool(cfg["auto_eligibility"])
        cfg["auto_doc_check"] = bool(cfg["auto_doc_check"])
        cfg["auto_prepare_checklist"] = bool(cfg["auto_prepare_checklist"])
        cfg["target_degrees"] = json.loads(cfg["target_degrees"])
        cfg["preferred_sources"] = json.loads(cfg["preferred_sources"])

        tasks = []
        for t in conn.execute("SELECT * FROM agent_tasks ORDER BY created_at DESC").fetchall():
            item = dict(t)
            item["payload"] = json.loads(item.pop("payload_json"))
            tasks.append(item)

        logs = [
            dict(r)
            for r in conn.execute("SELECT * FROM agent_logs ORDER BY created_at DESC LIMIT 20").fetchall()
        ]
    return JSONResponse({"config": cfg, "tasks": tasks, "logs": logs})


async def update_autopilot(request: Request) -> JSONResponse:
    body = await request.json()
    with get_connection() as conn:
        cur = dict(conn.execute("SELECT * FROM autopilot_config WHERE id = 1").fetchone())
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
            WHERE id = 1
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
            ),
        )
        add_agent_log(
            conn,
            "Autopilot Scan",
            f"Autopilot configuration {'activated' if active else 'paused'}",
            f"Cadence: {body.get('scan_cadence', cur['scan_cadence'])}; minimum award {format_inr(int(body.get('min_award', cur['min_award'])))}.",
            "Completed",
            "Autopilot Control",
        )
        conn.commit()
    return await get_autopilot(request)


async def trigger_autopilot_scan(request: Request) -> JSONResponse:
    with get_connection() as conn:
        result = run_autopilot_scan(conn)
    return JSONResponse(result)


async def approve_task(request: Request) -> JSONResponse:
    task_id = request.path_params["id"]
    now = utc_now_iso()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM agent_tasks WHERE id = ?", (task_id,)).fetchone()
        if not row:
            return JSONResponse({"error": "Task not found"}, status_code=404)
        payload = json.loads(row["payload_json"])
        action = payload.get("action")
        sch_id = payload.get("scholarship_id", row["scholarship_id"])

        if action == "create_application" and sch_id:
            existing = conn.execute(
                "SELECT id FROM applications WHERE scholarship_id = ?", (sch_id,)
            ).fetchone()
            if not existing:
                sch_row = conn.execute("SELECT * FROM scholarships WHERE id = ?", (sch_id,)).fetchone()
                if sch_row:
                    sch = parse_scholarship_row(sch_row)
                    docs = [dict(r) for r in conn.execute("SELECT * FROM documents").fetchall()]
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
                            id, scholarship_id, status, progress, portal_reference, submitted_at,
                            next_action, notes, checklist_json, timeline_json, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            f"app-{uuid.uuid4().hex[:8]}",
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
            conn.execute("UPDATE scholarships SET saved = 1 WHERE id = ?", (sch_id,))
        elif action == "verify_document" and payload.get("document_id"):
            conn.execute(
                "UPDATE documents SET verification_state = 'Verified', notes = 'NPCI / DBT seeding verified by student.' WHERE id = ?",
                (payload["document_id"],),
            )

        conn.execute(
            "UPDATE agent_tasks SET status = 'completed', resolved_at = ? WHERE id = ?",
            (now, task_id),
        )
        add_agent_log(
            conn,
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
    task_id = request.path_params["id"]
    now = utc_now_iso()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM agent_tasks WHERE id = ?", (task_id,)).fetchone()
        if not row:
            return JSONResponse({"error": "Task not found"}, status_code=404)
        conn.execute(
            "UPDATE agent_tasks SET status = 'dismissed', resolved_at = ? WHERE id = ?",
            (now, task_id),
        )
        add_agent_log(
            conn,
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
    action_type = request.query_params.get("action_type", "").strip()
    status = request.query_params.get("status", "").strip()
    query = "SELECT * FROM agent_logs WHERE 1=1"
    args: list[Any] = []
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

app = Starlette(debug=False, routes=routes)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="info")
