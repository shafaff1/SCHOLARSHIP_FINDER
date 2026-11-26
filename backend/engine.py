from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from db import utc_now_iso


def format_inr(amount: int | float) -> str:
    """Format integer/float using Indian numbering system (e.g. ₹1,00,000)."""
    n = int(round(amount))
    sign = "-" if n < 0 else ""
    s = str(abs(n))
    if len(s) <= 3:
        return f"{sign}₹{s}"
    last3 = s[-3:]
    rest = s[:-3]
    groups = []
    while len(rest) > 2:
        groups.insert(0, rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.insert(0, rest)
    return f"{sign}₹{','.join(groups)},{last3}"


def parse_scholarship_row(row: sqlite3.Row, saved: bool = False) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "provider": row["provider"],
        "scheme_category": row["scheme_category"],
        "state_scope": row["state_scope"],
        "portal_name": row["portal_name"],
        "official_url": row["official_url"],
        "submission_mode": row["submission_mode"],
        "degree_levels": json.loads(row["degree_levels"]),
        "courses": json.loads(row["courses"]),
        "fields": json.loads(row["fields"]),
        "award_amount": row["award_amount"],
        "award_display": row["award_display"],
        "deadline": row["deadline"],
        "verified_source": bool(row["verified_source"]),
        "source_domain": row["source_domain"],
        "renewal_rule": row["renewal_rule"],
        "description": row["description"],
        "criteria": json.loads(row["criteria_json"]),
        "required_docs": json.loads(row["required_docs"]),
        "saved": saved,
        "featured": bool(row["featured"]),
        "created_at": row["created_at"],
    }


def _format_expected(val: Any, field: str) -> str:
    if isinstance(val, list):
        return ", ".join(str(x) for x in val)
    if field == "family_income_inr" and isinstance(val, (int, float)):
        return format_inr(val)
    if field in ("marks_10th", "marks_12th") and isinstance(val, (int, float)):
        return f"{val}%"
    return str(val)


def _format_actual(val: Any, field: str) -> str:
    if val is None or str(val).strip() == "":
        return "Not provided"
    if field == "family_income_inr":
        try:
            return format_inr(float(val))
        except (TypeError, ValueError):
            return str(val)
    if field in ("marks_10th", "marks_12th"):
        return f"{val}%"
    return str(val)


def evaluate_scholarship(
    scholarship: dict[str, Any],
    profile: dict[str, Any],
    documents: list[dict[str, Any]],
) -> dict[str, Any]:
    """Deterministically evaluate an Indian student profile & vault readiness for a scheme."""
    eligible_criteria: list[dict[str, Any]] = []
    failed_criteria: list[dict[str, Any]] = []
    unknown_criteria: list[dict[str, Any]] = []
    missing_info: list[dict[str, str]] = []

    total_weight = 0
    earned_weight = 0
    required_failed = False

    try:
        dl = datetime.strptime(scholarship["deadline"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        days_left = (dl - datetime.now(timezone.utc)).days
    except ValueError:
        days_left = 0

    for rule in scholarship["criteria"]:
        weight = int(rule.get("weight", 20))
        total_weight += weight
        field = rule["field"]
        op = rule["op"]
        expected = rule["value"]
        required = bool(rule.get("required", True))
        actual_val = profile.get(field)

        is_blank = actual_val is None or (isinstance(actual_val, str) and not actual_val.strip())
        if is_blank:
            unknown_criteria.append(
                {
                    "id": rule["id"],
                    "label": rule["label"],
                    "field": field,
                    "expected": _format_expected(expected, field),
                    "actual": "Not provided",
                    "detail": f"Profile field '{field.replace('_', ' ')}' is incomplete; cannot assume eligibility.",
                }
            )
            missing_info.append(
                {
                    "field": field,
                    "label": field.replace("_", " ").title(),
                    "reason": f"Required to verify '{rule['label']}' without guessing.",
                }
            )
            continue

        passed = False
        detail = ""
        if op == "eq":
            passed = str(actual_val).strip().lower() == str(expected).strip().lower()
            detail = (
                f"Matches required value ({_format_expected(expected, field)})."
                if passed
                else f"Requires {_format_expected(expected, field)}; profile lists {_format_actual(actual_val, field)}."
            )
        elif op == "gte":
            try:
                num = float(actual_val)
                passed = num >= float(expected)
                detail = (
                    f"Your {_format_actual(num, field)} meets the minimum {_format_expected(expected, field)}."
                    if passed
                    else f"Your {_format_actual(num, field)} is below the required {_format_expected(expected, field)}."
                )
            except (TypeError, ValueError):
                passed = False
                detail = "Invalid numeric profile value."
        elif op == "lte":
            try:
                num = float(actual_val)
                passed = num <= float(expected)
                detail = (
                    f"Your {_format_actual(num, field)} is within the {_format_expected(expected, field)} ceiling."
                    if passed
                    else f"Your {_format_actual(num, field)} exceeds the {_format_expected(expected, field)} limit."
                )
            except (TypeError, ValueError):
                passed = False
                detail = "Invalid numeric profile value."
        elif op == "in":
            allowed = [str(v).strip().lower() for v in expected]
            passed = str(actual_val).strip().lower() in allowed
            detail = (
                f"Profile value '{_format_actual(actual_val, field)}' is eligible."
                if passed
                else f"Scheme covers {', '.join(str(x) for x in expected)}; profile lists '{actual_val}'."
            )
        elif op == "non_empty":
            passed = bool(str(actual_val).strip()) and str(actual_val).strip().lower() not in ("none", "n/a", "no")
            detail = (
                "Confirmed in student profile."
                if passed
                else "Not declared or not applicable in student profile."
            )

        entry = {
            "id": rule["id"],
            "label": rule["label"],
            "field": field,
            "expected": _format_expected(expected, field),
            "actual": _format_actual(actual_val, field),
            "detail": detail,
        }

        if passed:
            eligible_criteria.append(entry)
            earned_weight += weight
        else:
            failed_criteria.append(entry)
            if required:
                required_failed = True

    doc_by_cat: dict[str, list[dict[str, Any]]] = {}
    for doc in documents:
        doc_by_cat.setdefault(doc["category"], []).append(doc)

    required_docs_status: list[dict[str, Any]] = []
    ready_docs = 0.0
    has_missing_or_pending_docs = False
    for req_cat in scholarship["required_docs"]:
        matched = doc_by_cat.get(req_cat, [])
        if not matched:
            has_missing_or_pending_docs = True
            required_docs_status.append(
                {
                    "category": req_cat,
                    "status": "Missing",
                    "document_title": None,
                    "detail": "Upload this Indian scheme document in Document Vault.",
                }
            )
        else:
            verified_doc = next((d for d in matched if d["verification_state"] == "Verified"), matched[0])
            state = verified_doc["verification_state"]
            if state == "Verified":
                ready_docs += 1.0
            elif state == "Pending Review":
                ready_docs += 0.5
                has_missing_or_pending_docs = True
            else:
                has_missing_or_pending_docs = True
            required_docs_status.append(
                {
                    "category": req_cat,
                    "status": state,
                    "document_title": verified_doc["title"],
                    "document_id": verified_doc["id"],
                    "expiry_date": verified_doc["expiry_date"],
                    "detail": verified_doc["notes"] or f"Linked {verified_doc['file_name']}",
                }
            )

    doc_ratio = (ready_docs / len(scholarship["required_docs"])) if scholarship["required_docs"] else 1.0
    raw_score = round((earned_weight / max(total_weight, 1)) * 100)
    if required_failed:
        raw_score = min(raw_score, 45)

    if days_left < 0:
        eligibility_status = "Expired"
    elif not scholarship["verified_source"]:
        eligibility_status = "Not verified"
    elif required_failed:
        eligibility_status = "Not eligible"
    elif unknown_criteria:
        eligibility_status = "More information required"
    elif failed_criteria or has_missing_or_pending_docs:
        eligibility_status = "Potentially eligible"
    else:
        eligibility_status = "Eligible"

    if eligibility_status == "Expired":
        ai_explanation = (
            f"This scholarship cycle closed on {scholarship['deadline']} ({abs(days_left)} day(s) ago) and is marked Expired. "
            f"Wait for the next official announcement on {scholarship['portal_name']}."
        )
    elif eligibility_status == "Not verified":
        ai_explanation = (
            f"Source unverified. {scholarship['name']} lacks an official government, college, or registered trust domain. "
            f"Do not upload Aadhaar, bank passbook, or personal certificates until verified by your college scholarship cell."
        )
    elif eligibility_status == "Not eligible":
        blocker = failed_criteria[0]["detail"] if failed_criteria else "Mandatory Indian scheme criteria not met."
        ai_explanation = (
            f"Not eligible under your current profile ({raw_score}% criteria fit). Blocking rule: {blocker}"
        )
    elif eligibility_status == "More information required":
        missing_labels = ", ".join(c["label"] for c in unknown_criteria)
        ai_explanation = (
            f"More information required ({raw_score}% verified so far). ScholarFind AI never assumes eligibility for incomplete criteria: {missing_labels}."
        )
    elif eligibility_status == "Potentially eligible":
        ai_explanation = (
            f"Potentially eligible ({raw_score}% criteria verified). Core academic and income rules pass for {profile['full_name']}, "
            f"with {round(doc_ratio * 100)}% of required vault documents verified. Complete pending/missing certificates before manual submission on {scholarship['portal_name']}."
        )
    else:
        income_txt = format_inr(profile["family_income_inr"]) if profile.get("family_income_inr") is not None else "verified income"
        ai_explanation = (
            f"Fully eligible ({raw_score}% match). Your {profile.get('state')} domicile, {profile.get('course')} "
            f"and {income_txt} annual family income satisfy every official rule with 100% document readiness. "
            f"Proceed to manual submission on {scholarship['portal_name']}."
        )

    return {
        "scholarship_id": scholarship["id"],
        "match_percentage": raw_score,
        "eligibility_status": eligibility_status,
        "days_until_deadline": days_left,
        "doc_readiness_percentage": round(doc_ratio * 100),
        "eligible_criteria": eligible_criteria,
        "failed_criteria": failed_criteria,
        "unknown_criteria": unknown_criteria,
        "missing_info": missing_info,
        "required_docs_status": required_docs_status,
        "ai_explanation": ai_explanation,
    }


def add_agent_log(
    conn: sqlite3.Connection,
    user_id: str,
    action_type: str,
    action_title: str,
    detail: str,
    execution_status: str = "Completed",
    scholarship_name: str = "",
    scholarship_id: str = "",
) -> dict[str, Any]:
    log_id = f"log-{uuid.uuid4().hex[:10]}"
    now = utc_now_iso()
    conn.execute(
        """
        INSERT INTO agent_logs (
            id, user_id, action_type, action_title, scholarship_name,
            scholarship_id, detail, execution_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (log_id, user_id, action_type, action_title, scholarship_name, scholarship_id, detail, execution_status, now),
    )
    return {
        "id": log_id,
        "user_id": user_id,
        "action_type": action_type,
        "action_title": action_title,
        "scholarship_name": scholarship_name,
        "scholarship_id": scholarship_id,
        "detail": detail,
        "execution_status": execution_status,
        "created_at": now,
    }


def run_autopilot_scan(conn: sqlite3.Connection, user_id: str) -> dict[str, Any]:
    """Execute a live India-focused Autopilot sweep strictly scoped to the authenticated user."""
    profile_row = conn.execute("SELECT * FROM student_profile WHERE user_id = ?", (user_id,)).fetchone()
    profile = dict(profile_row)
    docs = [dict(r) for r in conn.execute("SELECT * FROM documents WHERE user_id = ?", (user_id,)).fetchall()]
    config_row = conn.execute("SELECT * FROM autopilot_config WHERE user_id = ?", (user_id,)).fetchone()
    config = dict(config_row)
    target_degrees = json.loads(config["target_degrees"])
    min_award = int(config["min_award"])
    deadline_alert_days = int(config["deadline_alert_days"])

    existing_apps = {
        r["scholarship_id"]
        for r in conn.execute("SELECT scholarship_id FROM applications WHERE user_id = ?", (user_id,)).fetchall()
    }
    existing_pending_tasks = {
        (r["scholarship_id"], r["task_type"])
        for r in conn.execute(
            "SELECT scholarship_id, task_type FROM agent_tasks WHERE user_id = ? AND status = 'awaiting_approval'",
            (user_id,),
        ).fetchall()
    }
    saved_ids = {
        r["scholarship_id"]
        for r in conn.execute("SELECT scholarship_id FROM user_saved_scholarships WHERE user_id = ?", (user_id,)).fetchall()
    }

    scholarships = [
        parse_scholarship_row(r, saved=(r["id"] in saved_ids))
        for r in conn.execute("SELECT * FROM scholarships").fetchall()
    ]

    evaluated_count = 0
    eligible_matches: list[tuple[dict[str, Any], dict[str, Any]]] = []
    tasks_created = 0
    logs_created: list[dict[str, Any]] = []

    for sch in scholarships:
        if sch["award_amount"] < min_award:
            continue
        if target_degrees and not any(deg in sch["degree_levels"] for deg in target_degrees):
            continue
        evaluated_count += 1
        eval_res = evaluate_scholarship(sch, profile, docs)
        if eval_res["eligibility_status"] in ("Eligible", "Potentially eligible"):
            eligible_matches.append((sch, eval_res))

            if (
                config["auto_prepare_checklist"]
                and sch["id"] not in existing_apps
                and (sch["id"], "application") not in existing_pending_tasks
                and 0 <= eval_res["days_until_deadline"] <= deadline_alert_days
            ):
                task_id = f"task-{uuid.uuid4().hex[:8]}"
                now = utc_now_iso()
                conn.execute(
                    """
                    INSERT INTO agent_tasks (
                        id, user_id, title, description, task_type, scholarship_id,
                        status, payload_json, created_at, resolved_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        task_id,
                        user_id,
                        f"Prepare Checklist for {sch['name']}",
                        f"Status: {eval_res['eligibility_status']} ({eval_res['match_percentage']}% fit) with {eval_res['days_until_deadline']} days left before {sch['deadline']}. Approve to prepare manual filing checklist for {sch['portal_name']}.",
                        "application",
                        sch["id"],
                        "awaiting_approval",
                        json.dumps({"scholarship_id": sch["id"], "action": "create_application"}),
                        now,
                        "",
                    ),
                )
                tasks_created += 1
                logs_created.append(
                    add_agent_log(
                        conn,
                        user_id,
                        "Deadline Monitored",
                        f"Flagged {eval_res['days_until_deadline']}-day portal deadline",
                        f"Prepared manual submission checklist approval for {sch['portal_name']} ({sch['award_display']}).",
                        "Needs Action",
                        sch["name"],
                        sch["id"],
                    )
                )

    pending_docs = [d for d in docs if d["verification_state"] != "Verified"]
    if config["auto_doc_check"]:
        logs_created.append(
            add_agent_log(
                conn,
                user_id,
                "Documents Analyzed",
                f"Audited {len(docs)} Indian vault credentials",
                (
                    "No documents uploaded yet; add certificates required by your target schemes."
                    if len(docs) == 0
                    else f"{len(docs) - len(pending_docs)} verified, {len(pending_docs)} awaiting review."
                ),
                "Flagged" if pending_docs else "Completed",
                "Document Vault",
                "",
            )
        )

    now = utc_now_iso()
    next_scan = (datetime.now(timezone.utc) + timedelta(hours=6)).replace(microsecond=0).isoformat()
    conn.execute(
        "UPDATE autopilot_config SET last_scan_at = ?, next_scan_at = ? WHERE user_id = ?",
        (now, next_scan, user_id),
    )

    logs_created.append(
        add_agent_log(
            conn,
            user_id,
            "Autopilot Scan",
            f"Completed India scheme sweep across {evaluated_count} programs",
            f"Found {len(eligible_matches)} eligible/potentially eligible schemes; queued {tasks_created} approval task(s).",
            "Completed",
            f"{evaluated_count} Indian Schemes",
            "",
        )
    )
    conn.commit()

    return {
        "scanned_count": evaluated_count,
        "eligible_matches": len(eligible_matches),
        "tasks_created": tasks_created,
        "last_scan_at": now,
        "next_scan_at": next_scan,
        "logs_created": logs_created,
    }
