from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "scholarfind.db"
UPLOAD_DIR = BASE_DIR / "uploads"

SCHEMA_VERSION = "india_auth_v1"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def future_date_iso(days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%d")


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    with get_connection() as conn:
        meta_exists = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_meta'"
        ).fetchone()
        current_ver = None
        if meta_exists:
            row = conn.execute("SELECT value FROM schema_meta WHERE key = 'version'").fetchone()
            current_ver = row["value"] if row else None

        if current_ver != SCHEMA_VERSION:
            conn.executescript(
                """
                DROP TABLE IF EXISTS agent_logs;
                DROP TABLE IF EXISTS agent_tasks;
                DROP TABLE IF EXISTS autopilot_config;
                DROP TABLE IF EXISTS applications;
                DROP TABLE IF EXISTS user_saved_scholarships;
                DROP TABLE IF EXISTS documents;
                DROP TABLE IF EXISTS scholarships;
                DROP TABLE IF EXISTS student_profile;
                DROP TABLE IF EXISTS auth_tokens;
                DROP TABLE IF EXISTS sessions;
                DROP TABLE IF EXISTS users;
                DROP TABLE IF EXISTS schema_meta;
                """
            )

        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS schema_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                email_verified INTEGER NOT NULL DEFAULT 0,
                terms_accepted_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TEXT NOT NULL,
                revoked_at TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS auth_tokens (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                token_hash TEXT NOT NULL UNIQUE,
                token_type TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                used_at TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS student_profile (
                user_id TEXT PRIMARY KEY,
                onboarding_completed INTEGER NOT NULL DEFAULT 0,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL,
                nationality TEXT NOT NULL DEFAULT 'Indian',
                state TEXT NOT NULL DEFAULT '',
                district TEXT NOT NULL DEFAULT '',
                college TEXT NOT NULL DEFAULT '',
                institution_type TEXT NOT NULL DEFAULT '',
                institution_recognition TEXT NOT NULL DEFAULT '',
                degree_level TEXT NOT NULL DEFAULT '',
                course TEXT NOT NULL DEFAULT '',
                branch TEXT NOT NULL DEFAULT '',
                academic_year INTEGER,
                semester TEXT NOT NULL DEFAULT '',
                marks_10th REAL,
                marks_12th REAL,
                cgpa REAL,
                family_income_inr INTEGER,
                community_category TEXT NOT NULL DEFAULT '',
                gender TEXT NOT NULL DEFAULT '',
                disability_status TEXT NOT NULL DEFAULT '',
                first_graduate TEXT NOT NULL DEFAULT '',
                special_category TEXT NOT NULL DEFAULT '',
                certificates_available TEXT NOT NULL DEFAULT '[]',
                achievements TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS scholarships (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                provider TEXT NOT NULL,
                scheme_category TEXT NOT NULL,
                state_scope TEXT NOT NULL,
                portal_name TEXT NOT NULL,
                official_url TEXT NOT NULL,
                submission_mode TEXT NOT NULL,
                degree_levels TEXT NOT NULL,
                courses TEXT NOT NULL,
                fields TEXT NOT NULL,
                award_amount INTEGER NOT NULL,
                award_display TEXT NOT NULL,
                deadline TEXT NOT NULL,
                verified_source INTEGER NOT NULL DEFAULT 1,
                source_domain TEXT NOT NULL,
                renewal_rule TEXT NOT NULL,
                description TEXT NOT NULL,
                criteria_json TEXT NOT NULL,
                required_docs TEXT NOT NULL,
                featured INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_saved_scholarships (
                user_id TEXT NOT NULL,
                scholarship_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (user_id, scholarship_id),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (scholarship_id) REFERENCES scholarships(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                file_name TEXT NOT NULL,
                file_size INTEGER NOT NULL,
                mime_type TEXT NOT NULL,
                content_preview TEXT NOT NULL,
                stored_path TEXT NOT NULL DEFAULT '',
                verification_state TEXT NOT NULL,
                expiry_date TEXT NOT NULL DEFAULT '',
                uploaded_at TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS applications (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                scholarship_id TEXT NOT NULL,
                status TEXT NOT NULL,
                progress INTEGER NOT NULL,
                portal_reference TEXT NOT NULL DEFAULT '',
                submitted_at TEXT NOT NULL DEFAULT '',
                next_action TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                checklist_json TEXT NOT NULL,
                timeline_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE (user_id, scholarship_id),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (scholarship_id) REFERENCES scholarships(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS autopilot_config (
                user_id TEXT PRIMARY KEY,
                active INTEGER NOT NULL DEFAULT 1,
                min_award INTEGER NOT NULL DEFAULT 10000,
                target_degrees TEXT NOT NULL,
                preferred_sources TEXT NOT NULL,
                auto_discovery INTEGER NOT NULL DEFAULT 1,
                auto_eligibility INTEGER NOT NULL DEFAULT 1,
                auto_doc_check INTEGER NOT NULL DEFAULT 1,
                auto_prepare_checklist INTEGER NOT NULL DEFAULT 1,
                deadline_alert_days INTEGER NOT NULL DEFAULT 30,
                scan_cadence TEXT NOT NULL DEFAULT 'Every 6 hours',
                last_scan_at TEXT NOT NULL DEFAULT '',
                next_scan_at TEXT NOT NULL DEFAULT '',
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS agent_tasks (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                task_type TEXT NOT NULL,
                scholarship_id TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL,
                payload_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL,
                resolved_at TEXT NOT NULL DEFAULT '',
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS agent_logs (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                action_type TEXT NOT NULL,
                action_title TEXT NOT NULL,
                scholarship_name TEXT NOT NULL DEFAULT '',
                scholarship_id TEXT NOT NULL DEFAULT '',
                detail TEXT NOT NULL,
                execution_status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
            CREATE INDEX IF NOT EXISTS idx_documents_user ON documents(user_id);
            CREATE INDEX IF NOT EXISTS idx_applications_user ON applications(user_id);
            CREATE INDEX IF NOT EXISTS idx_tasks_user ON agent_tasks(user_id);
            CREATE INDEX IF NOT EXISTS idx_logs_user ON agent_logs(user_id);
            """
        )

        conn.execute(
            "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('version', ?)",
            (SCHEMA_VERSION,),
        )

        existing_scholarships = conn.execute("SELECT COUNT(*) FROM scholarships").fetchone()[0]
        if existing_scholarships == 0:
            _seed_scholarships(conn)


def create_user_workspace(conn: sqlite3.Connection, user_id: str, full_name: str, email: str) -> None:
    """Initialize isolated profile, autopilot config, and initial real registration log for a new user."""
    now = utc_now_iso()
    conn.execute(
        """
        INSERT INTO student_profile (
            user_id, onboarding_completed, full_name, email, nationality, updated_at
        ) VALUES (?, 0, ?, ?, 'Indian', ?)
        """,
        (user_id, full_name, email, now),
    )
    conn.execute(
        """
        INSERT INTO autopilot_config (
            user_id, active, min_award, target_degrees, preferred_sources,
            auto_discovery, auto_eligibility, auto_doc_check, auto_prepare_checklist,
            deadline_alert_days, scan_cadence, last_scan_at, next_scan_at
        ) VALUES (?, 1, 10000, ?, ?, 1, 1, 1, 1, 30, 'Every 6 hours', '', '')
        """,
        (
            user_id,
            json.dumps(["UG", "PG", "Diploma"]),
            json.dumps(["Government of India", "State Government", "Private & CSR", "NGO & Trust"]),
        ),
    )
    conn.execute(
        """
        INSERT INTO agent_logs (
            id, user_id, action_type, action_title, scholarship_name,
            scholarship_id, detail, execution_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            f"log-{uuid.uuid4().hex[:10]}",
            user_id,
            "Eligibility Checked",
            "Created isolated student workspace",
            "Indian Student Profile",
            "",
            "Account registered. Complete your Indian academic profile to evaluate scholarship eligibility accurately.",
            "Needs Action",
            now,
        ),
    )


def _seed_scholarships(conn: sqlite3.Connection) -> None:
    now = utc_now_iso()

    scholarships: list[dict[str, Any]] = [
        {
            "id": "sch-aicte-pragati",
            "name": "AICTE Pragati Scholarship Scheme for Girl Students",
            "provider": "All India Council for Technical Education (AICTE)",
            "scheme_category": "Government of India",
            "state_scope": "All India",
            "portal_name": "National Scholarship Portal (NSP)",
            "official_url": "https://scholarships.gov.in",
            "submission_mode": "Manual submission required on National Scholarship Portal (NSP) with One-Time Registration (OTR)",
            "degree_levels": ["UG", "Diploma"],
            "courses": ["B.E.", "B.Tech", "Polytechnic"],
            "fields": ["Engineering", "Technical"],
            "award_amount": 50000,
            "award_display": "₹50,000 / year",
            "deadline": future_date_iso(18),
            "verified_source": 1,
            "source_domain": "scholarships.gov.in",
            "renewal_rule": "Renewal requires passing current academic year without backlogs and 75%+ attendance.",
            "description": "Central Government AICTE scheme supporting meritorious girl students admitted to first/second year (lateral entry) of AICTE-approved technical degree or diploma courses.",
            "criteria": [
                {"id": "c1", "label": "Indian Nationality", "field": "nationality", "op": "eq", "value": "Indian", "weight": 20, "required": True},
                {"id": "c2", "label": "Female Applicant", "field": "gender", "op": "eq", "value": "Female", "weight": 20, "required": True},
                {"id": "c3", "label": "Technical Degree / Diploma (B.E., B.Tech, Polytechnic)", "field": "course", "op": "in", "value": ["B.E.", "B.Tech", "Polytechnic"], "weight": 25, "required": True},
                {"id": "c4", "label": "Annual Family Income <= ₹8,00,000", "field": "family_income_inr", "op": "lte", "value": 800000, "weight": 20, "required": True},
                {"id": "c5", "label": "AICTE / UGC Recognized Institution", "field": "institution_recognition", "op": "in", "value": ["UGC / AICTE Recognized", "AICTE Approved"], "weight": 15, "required": True},
            ],
            "required_docs": ["Aadhaar", "10th Marksheet", "12th Marksheet", "Income Certificate", "Admission Proof", "Bonafide Certificate", "Bank Passbook"],
            "featured": 1,
        },
        {
            "id": "sch-nsp-csss",
            "name": "Central Sector Scheme of Scholarship (CSSS)",
            "provider": "Ministry of Education, Government of India",
            "scheme_category": "Government of India",
            "state_scope": "All India",
            "portal_name": "National Scholarship Portal (NSP)",
            "official_url": "https://scholarships.gov.in",
            "submission_mode": "Manual submission required on National Scholarship Portal (NSP) and institute nodal verification",
            "degree_levels": ["UG", "PG"],
            "courses": ["B.E.", "B.Tech", "B.Sc", "B.Com", "B.A.", "MBBS", "PG"],
            "fields": ["Engineering", "Science", "Commerce", "Arts", "Medical"],
            "award_amount": 20000,
            "award_display": "₹12,000 – ₹20,000 / year",
            "deadline": future_date_iso(26),
            "verified_source": 1,
            "source_domain": "scholarships.gov.in",
            "renewal_rule": "Minimum 50% marks and 75% attendance in previous semester/year for annual renewal on NSP.",
            "description": "Department of Higher Education merit-cum-means scholarship for top 20th percentile Class 12 / HSC students pursuing regular UG or PG degrees in India.",
            "criteria": [
                {"id": "c1", "label": "Indian Nationality", "field": "nationality", "op": "eq", "value": "Indian", "weight": 20, "required": True},
                {"id": "c2", "label": "Class 12 / HSC Marks >= 80%", "field": "marks_12th", "op": "gte", "value": 80, "weight": 30, "required": True},
                {"id": "c3", "label": "Annual Family Income <= ₹4,50,000", "field": "family_income_inr", "op": "lte", "value": 450000, "weight": 25, "required": True},
                {"id": "c4", "label": "UG or PG Regular Enrollment", "field": "degree_level", "op": "in", "value": ["UG", "PG"], "weight": 15, "required": True},
                {"id": "c5", "label": "Recognized Indian University / College", "field": "institution_recognition", "op": "in", "value": ["UGC / AICTE Recognized", "AICTE Approved", "UGC Recognized"], "weight": 10, "required": True},
            ],
            "required_docs": ["Aadhaar", "12th Marksheet", "Income Certificate", "Bonafide Certificate", "Bank Passbook", "Passport-size Photograph"],
            "featured": 1,
        },
        {
            "id": "sch-tn-first-grad",
            "name": "Tamil Nadu First Graduate Tuition Fee Concession",
            "provider": "Department of Higher Education, Govt. of Tamil Nadu",
            "scheme_category": "State Government",
            "state_scope": "Tamil Nadu",
            "portal_name": "Tamil Nadu State Scholarship / TNEA Portal",
            "official_url": "https://ssp.tn.gov.in",
            "submission_mode": "Manual verification via Tamil Nadu SSP & College Nodal Officer",
            "degree_levels": ["UG"],
            "courses": ["B.E.", "B.Tech", "MBBS", "B.Sc"],
            "fields": ["Engineering", "Medical", "Professional"],
            "award_amount": 25000,
            "award_display": "₹25,000 / year Tuition Waiver",
            "deadline": future_date_iso(14),
            "verified_source": 1,
            "source_domain": "ssp.tn.gov.in",
            "renewal_rule": "Continued regular academic promotion verified by college principal each academic year.",
            "description": "State welfare tuition concession for Tamil Nadu domiciled students who are the first graduate in their family entering professional UG courses.",
            "criteria": [
                {"id": "c1", "label": "Indian Nationality", "field": "nationality", "op": "eq", "value": "Indian", "weight": 15, "required": True},
                {"id": "c2", "label": "Tamil Nadu State Domicile", "field": "state", "op": "eq", "value": "Tamil Nadu", "weight": 25, "required": True},
                {"id": "c3", "label": "First-Generation Graduate Status (Yes)", "field": "first_graduate", "op": "eq", "value": "Yes", "weight": 35, "required": True},
                {"id": "c4", "label": "Professional UG Course (B.E./B.Tech/MBBS)", "field": "course", "op": "in", "value": ["B.E.", "B.Tech", "MBBS"], "weight": 25, "required": True},
            ],
            "required_docs": ["First Graduate Certificate", "Domicile Certificate", "Community Certificate", "12th Marksheet", "Admission Proof", "Aadhaar"],
            "featured": 1,
        },
        {
            "id": "sch-tn-bcmbc",
            "name": "Tamil Nadu BC / MBC / DNC Post-Matric Scholarship",
            "provider": "BC, MBC & Minorities Welfare Dept., Govt. of Tamil Nadu",
            "scheme_category": "State Government",
            "state_scope": "Tamil Nadu",
            "portal_name": "Tamil Nadu State Scholarship Portal (SSP)",
            "official_url": "https://ssp.tn.gov.in",
            "submission_mode": "Manual submission via TN SSP and college UMIS institutional endorsement",
            "degree_levels": ["UG", "PG", "Diploma", "ITI"],
            "courses": ["B.E.", "B.Tech", "B.Sc", "B.Com", "B.A.", "Polytechnic", "ITI"],
            "fields": ["Engineering", "Science", "Commerce", "Arts", "Polytechnic"],
            "award_amount": 18000,
            "award_display": "₹18,000 / year Fee + Maintenance",
            "deadline": future_date_iso(22),
            "verified_source": 1,
            "source_domain": "ssp.tn.gov.in",
            "renewal_rule": "Renewal requires clean academic progression and verified semester attendance.",
            "description": "Post-matric state scholarship reimbursing special fees, exam fees, and maintenance allowance for BC, MBC, and DNC students in Tamil Nadu.",
            "criteria": [
                {"id": "c1", "label": "Tamil Nadu State Domicile", "field": "state", "op": "eq", "value": "Tamil Nadu", "weight": 25, "required": True},
                {"id": "c2", "label": "Community Category (BC / MBC / DNC)", "field": "community_category", "op": "in", "value": ["BC", "MBC", "DNC"], "weight": 30, "required": True},
                {"id": "c3", "label": "Annual Family Income <= ₹2,50,000", "field": "family_income_inr", "op": "lte", "value": 250000, "weight": 30, "required": True},
                {"id": "c4", "label": "Government or Recognized College", "field": "institution_type", "op": "in", "value": ["Government", "Government-Aided", "Private Recognized"], "weight": 15, "required": True},
            ],
            "required_docs": ["Aadhaar", "Community Certificate", "Income Certificate", "Bonafide Certificate", "Semester Marksheets", "Bank Passbook"],
            "featured": 0,
        },
        {
            "id": "sch-ffe-india",
            "name": "Foundation for Excellence (FFE) Engineering & Medical Grant",
            "provider": "Foundation for Excellence India Trust",
            "scheme_category": "NGO & Trust",
            "state_scope": "All India",
            "portal_name": "FFE Scholar Portal",
            "official_url": "https://ffe.org",
            "submission_mode": "Manual portal application on ffe.org followed by facilitator interview",
            "degree_levels": ["UG"],
            "courses": ["B.E.", "B.Tech", "MBBS"],
            "fields": ["Engineering", "Medical"],
            "award_amount": 50000,
            "award_display": "₹50,000 / year",
            "deadline": future_date_iso(30),
            "verified_source": 1,
            "source_domain": "ffe.org",
            "renewal_rule": "Maintain CGPA >= 7.0 or equivalent marks and participate in FFE mentorship modules.",
            "description": "National merit-cum-means NGO scholarship supporting financially constrained students enrolled in B.E., B.Tech, and MBBS programs across India.",
            "criteria": [
                {"id": "c1", "label": "Indian Nationality", "field": "nationality", "op": "eq", "value": "Indian", "weight": 15, "required": True},
                {"id": "c2", "label": "Course (B.E. / B.Tech / MBBS)", "field": "course", "op": "in", "value": ["B.E.", "B.Tech", "MBBS"], "weight": 25, "required": True},
                {"id": "c3", "label": "Class 12 / HSC Marks >= 70%", "field": "marks_12th", "op": "gte", "value": 70, "weight": 25, "required": True},
                {"id": "c4", "label": "Annual Family Income <= ₹3,00,000", "field": "family_income_inr", "op": "lte", "value": 300000, "weight": 35, "required": True},
            ],
            "required_docs": ["10th Marksheet", "12th Marksheet", "Admission Proof", "Income Certificate", "Bonafide Certificate", "Bank Passbook", "Signature"],
            "featured": 0,
        },
        {
            "id": "sch-hdfc-ecss",
            "name": "HDFC Bank Parivartan's ECSS Programme (UG/PG)",
            "provider": "HDFC Bank CSR Initiative",
            "scheme_category": "Private & CSR",
            "state_scope": "All India",
            "portal_name": "HDFC Parivartan Scholarship Portal",
            "official_url": "https://www.hdfcbankecss.com",
            "submission_mode": "Manual online submission through CSR scholarship portal",
            "degree_levels": ["UG", "PG", "Diploma"],
            "courses": ["B.E.", "B.Tech", "B.Sc", "B.Com", "B.A.", "MBBS", "Polytechnic"],
            "fields": ["Engineering", "Medical", "Science", "Commerce", "Arts"],
            "award_amount": 75000,
            "award_display": "₹50,000 – ₹75,000 / year",
            "deadline": future_date_iso(34),
            "verified_source": 1,
            "source_domain": "hdfcbankecss.com",
            "renewal_rule": "One-time annual disbursement; re-application evaluated on latest semester academic record.",
            "description": "CSR merit-cum-means financial assistance supporting students in India facing personal or family financial distress to continue higher education.",
            "criteria": [
                {"id": "c1", "label": "Indian Nationality", "field": "nationality", "op": "eq", "value": "Indian", "weight": 20, "required": True},
                {"id": "c2", "label": "Previous Marks >= 55% (12th / UG)", "field": "marks_12th", "op": "gte", "value": 55, "weight": 25, "required": True},
                {"id": "c3", "label": "Annual Family Income <= ₹2,50,000", "field": "family_income_inr", "op": "lte", "value": 250000, "weight": 35, "required": True},
                {"id": "c4", "label": "Recognized Indian College", "field": "institution_recognition", "op": "in", "value": ["UGC / AICTE Recognized", "AICTE Approved", "UGC Recognized"], "weight": 20, "required": True},
            ],
            "required_docs": ["Admission Proof", "College ID", "Income Certificate", "12th Marksheet", "Semester Marksheets", "Bank Passbook", "Passport-size Photograph"],
            "featured": 0,
        },
        {
            "id": "sch-reliance-ug",
            "name": "Reliance Foundation Undergraduate Scholarship",
            "provider": "Reliance Foundation",
            "scheme_category": "Corporate & Foundation",
            "state_scope": "All India",
            "portal_name": "Reliance Foundation Scholarships Portal",
            "official_url": "https://www.scholarships.reliancefoundation.org",
            "submission_mode": "Manual portal application + mandatory online aptitude test",
            "degree_levels": ["UG"],
            "courses": ["B.E.", "B.Tech", "B.Sc", "B.Com", "B.A."],
            "fields": ["Engineering", "Science", "Commerce", "Arts"],
            "award_amount": 50000,
            "award_display": "₹50,000 / year (Up to ₹2,00,000)",
            "deadline": future_date_iso(41),
            "verified_source": 1,
            "source_domain": "scholarships.reliancefoundation.org",
            "renewal_rule": "Satisfactory academic progression across UG semesters.",
            "description": "Merit-cum-means national foundation award for 5,000 undergraduate scholars across all streams in recognized Indian colleges.",
            "criteria": [
                {"id": "c1", "label": "Indian Resident Citizen", "field": "nationality", "op": "eq", "value": "Indian", "weight": 20, "required": True},
                {"id": "c2", "label": "First-Year UG Enrollment (Year 1)", "field": "academic_year", "op": "lte", "value": 1, "weight": 30, "required": True},
                {"id": "c3", "label": "Class 12 / HSC Marks >= 60%", "field": "marks_12th", "op": "gte", "value": 60, "weight": 25, "required": True},
                {"id": "c4", "label": "Annual Family Income <= ₹15,00,000", "field": "family_income_inr", "op": "lte", "value": 1500000, "weight": 25, "required": True},
            ],
            "required_docs": ["10th Marksheet", "12th Marksheet", "Bonafide Certificate", "Income Certificate", "Passport-size Photograph", "Bank Account Details"],
            "featured": 0,
        },
        {
            "id": "sch-aicte-swanath",
            "name": "AICTE Swanath Scholarship Scheme",
            "provider": "All India Council for Technical Education (AICTE)",
            "scheme_category": "Government of India",
            "state_scope": "All India",
            "portal_name": "National Scholarship Portal (NSP)",
            "official_url": "https://scholarships.gov.in",
            "submission_mode": "Manual submission required on NSP with category supporting certificates",
            "degree_levels": ["UG", "Diploma"],
            "courses": ["B.E.", "B.Tech", "Polytechnic"],
            "fields": ["Engineering", "Technical"],
            "award_amount": 50000,
            "award_display": "₹50,000 / year",
            "deadline": future_date_iso(28),
            "verified_source": 1,
            "source_domain": "scholarships.gov.in",
            "renewal_rule": "Annual promotion verification by institution on NSP.",
            "description": "AICTE technical education support for orphans, wards of parents lost to COVID-19, and wards of Armed Forces / Central Paramilitary Forces martyred in action.",
            "criteria": [
                {"id": "c1", "label": "Indian Nationality", "field": "nationality", "op": "eq", "value": "Indian", "weight": 20, "required": True},
                {"id": "c2", "label": "Technical Degree / Diploma Course", "field": "course", "op": "in", "value": ["B.E.", "B.Tech", "Polytechnic"], "weight": 25, "required": True},
                {"id": "c3", "label": "Annual Family Income <= ₹8,00,000", "field": "family_income_inr", "op": "lte", "value": 800000, "weight": 20, "required": True},
                {"id": "c4", "label": "Swanath Eligible Special Category", "field": "special_category", "op": "non_empty", "value": True, "weight": 35, "required": True},
            ],
            "required_docs": ["Aadhaar", "10th Marksheet", "12th Marksheet", "Income Certificate", "Bonafide Certificate", "Bank Passbook"],
            "featured": 0,
        },
        {
            "id": "sch-tn-scst",
            "name": "Tamil Nadu Adi Dravidar & Tribal Welfare Post-Matric Scholarship",
            "provider": "Adi Dravidar & Tribal Welfare Dept., Govt. of Tamil Nadu",
            "scheme_category": "State Government",
            "state_scope": "Tamil Nadu",
            "portal_name": "Tamil Nadu State Scholarship Portal (SSP)",
            "official_url": "https://ssp.tn.gov.in",
            "submission_mode": "Manual portal application on TN SSP and college verification",
            "degree_levels": ["UG", "PG", "Diploma", "ITI"],
            "courses": ["B.E.", "B.Tech", "B.Sc", "B.Com", "B.A.", "MBBS", "Polytechnic", "ITI"],
            "fields": ["Engineering", "Medical", "Science", "Commerce", "Arts", "Polytechnic"],
            "award_amount": 35000,
            "award_display": "Up to ₹35,000 Fee + Maintenance",
            "deadline": future_date_iso(25),
            "verified_source": 1,
            "source_domain": "ssp.tn.gov.in",
            "renewal_rule": "Minimum 75% attendance and annual promotion verification.",
            "description": "State post-matric scholarship covering compulsory non-refundable tuition fees and monthly maintenance allowance for SC/ST/SCC students in Tamil Nadu.",
            "criteria": [
                {"id": "c1", "label": "Tamil Nadu State Domicile", "field": "state", "op": "eq", "value": "Tamil Nadu", "weight": 25, "required": True},
                {"id": "c2", "label": "Community Category (SC / ST / SCC)", "field": "community_category", "op": "in", "value": ["SC", "ST", "SCC"], "weight": 45, "required": True},
                {"id": "c3", "label": "Annual Family Income <= ₹2,50,000", "field": "family_income_inr", "op": "lte", "value": 250000, "weight": 30, "required": True},
            ],
            "required_docs": ["Aadhaar", "Caste Certificate", "Income Certificate", "Bonafide Certificate", "College ID", "Previous Academic Records", "Bank Passbook"],
            "featured": 0,
        },
        {
            "id": "sch-nsp-depwd",
            "name": "Post-Matric Scholarship for Students with Disabilities",
            "provider": "Dept. of Empowerment of Persons with Disabilities (MSJE)",
            "scheme_category": "Government of India",
            "state_scope": "All India",
            "portal_name": "National Scholarship Portal (NSP)",
            "official_url": "https://scholarships.gov.in",
            "submission_mode": "Manual submission required on NSP with UDID / Disability Certificate",
            "degree_levels": ["UG", "PG", "Diploma"],
            "courses": ["B.E.", "B.Tech", "B.Sc", "B.Com", "B.A.", "MBBS", "Polytechnic"],
            "fields": ["Engineering", "Medical", "Science", "Commerce", "Arts"],
            "award_amount": 42000,
            "award_display": "₹42,000 Fee + Disability Allowance",
            "deadline": future_date_iso(36),
            "verified_source": 1,
            "source_domain": "scholarships.gov.in",
            "renewal_rule": "Satisfactory academic promotion verified by institution.",
            "description": "Ministry of Social Justice and Empowerment scholarship covering tuition reimbursement, book grant, and assistive allowance for students with benchmark disabilities.",
            "criteria": [
                {"id": "c1", "label": "Indian Nationality", "field": "nationality", "op": "eq", "value": "Indian", "weight": 20, "required": True},
                {"id": "c2", "label": "Benchmark Disability (>= 40%)", "field": "disability_status", "op": "eq", "value": "Yes (40%+ Benchmark)", "weight": 50, "required": True},
                {"id": "c3", "label": "Annual Family Income <= ₹2,50,000", "field": "family_income_inr", "op": "lte", "value": 250000, "weight": 30, "required": True},
            ],
            "required_docs": ["Disability Certificate", "Aadhaar", "Income Certificate", "Bonafide Certificate", "Previous Academic Records", "Bank Passbook"],
            "featured": 0,
        },
        {
            "id": "sch-ugc-ishan-uday",
            "name": "UGC Ishan Uday Special Scholarship (North Eastern Region)",
            "provider": "University Grants Commission (UGC)",
            "scheme_category": "Government of India",
            "state_scope": "North Eastern States",
            "portal_name": "National Scholarship Portal (NSP) — UGC",
            "official_url": "https://scholarships.gov.in",
            "submission_mode": "Manual submission required on NSP with NER Domicile Certificate",
            "degree_levels": ["UG"],
            "courses": ["B.E.", "B.Tech", "B.Sc", "B.Com", "B.A.", "MBBS"],
            "fields": ["Engineering", "Medical", "Science", "Commerce", "Arts"],
            "award_amount": 96000,
            "award_display": "₹96,000 / year (₹8,000/month)",
            "deadline": future_date_iso(32),
            "verified_source": 1,
            "source_domain": "scholarships.gov.in",
            "renewal_rule": "Continuous regular study without year drop.",
            "description": "UGC special scholarship promoting higher education access for domiciled students of the North Eastern Region enrolled in recognized Indian universities.",
            "criteria": [
                {"id": "c1", "label": "North Eastern State Domicile", "field": "state", "op": "in", "value": ["Assam", "Arunachal Pradesh", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Sikkim", "Tripura"], "weight": 45, "required": True},
                {"id": "c2", "label": "Annual Family Income <= ₹4,50,000", "field": "family_income_inr", "op": "lte", "value": 450000, "weight": 30, "required": True},
                {"id": "c3", "label": "UG Degree Enrollment", "field": "degree_level", "op": "eq", "value": "UG", "weight": 25, "required": True},
            ],
            "required_docs": ["Domicile Certificate", "Income Certificate", "12th Marksheet", "Bonafide Certificate", "Aadhaar", "Bank Passbook"],
            "featured": 0,
        },
        {
            "id": "sch-regional-trust-unverified",
            "name": "Southern Engineering Alumni Bursary (Unverified Notice)",
            "provider": "Independent Alumni Collective",
            "scheme_category": "Private & Trust",
            "state_scope": "Tamil Nadu",
            "portal_name": "External Notice (Unverified)",
            "official_url": "",
            "submission_mode": "Official portal unverified — verify directly with college scholarship cell before sharing documents",
            "degree_levels": ["UG"],
            "courses": ["B.E.", "B.Tech"],
            "fields": ["Engineering"],
            "award_amount": 30000,
            "award_display": "₹30,000 (Unverified)",
            "deadline": future_date_iso(45),
            "verified_source": 0,
            "source_domain": "Unverified source",
            "renewal_rule": "Terms not verified from an official trust registry.",
            "description": "Circulated college notice lacking an official verified trust portal or published notification PDF. Highlighted transparently as unverified.",
            "criteria": [
                {"id": "c1", "label": "Tamil Nadu Engineering College", "field": "state", "op": "eq", "value": "Tamil Nadu", "weight": 50, "required": True},
                {"id": "c2", "label": "CGPA >= 8.0", "field": "cgpa", "op": "gte", "value": 8.0, "weight": 50, "required": True},
            ],
            "required_docs": ["College ID", "Semester Marksheets"],
            "featured": 0,
        },
        {
            "id": "sch-closed-merit-cycle",
            "name": "INSPIRE Scholarship for Higher Education (Previous Cycle)",
            "provider": "Department of Science & Technology (DST), Govt. of India",
            "scheme_category": "Government of India",
            "state_scope": "All India",
            "portal_name": "DST INSPIRE Online Portal",
            "official_url": "https://online-inspire.gov.in",
            "submission_mode": "Manual portal application on online-inspire.gov.in (current cycle closed)",
            "degree_levels": ["UG", "PG"],
            "courses": ["B.Sc", "M.Sc"],
            "fields": ["Basic & Natural Sciences"],
            "award_amount": 80000,
            "award_display": "₹80,000 / year",
            "deadline": future_date_iso(-6),
            "verified_source": 1,
            "source_domain": "online-inspire.gov.in",
            "renewal_rule": "Minimum 7.0 CGPA or 60% annual marks in natural sciences.",
            "description": "DST scholarship supporting top 1% Class 12 board students pursuing B.Sc/Integrated M.Sc in natural sciences. Shown to track closed/expired cycles accurately.",
            "criteria": [
                {"id": "c1", "label": "Indian Nationality", "field": "nationality", "op": "eq", "value": "Indian", "weight": 25, "required": True},
                {"id": "c2", "label": "Natural Sciences Course (B.Sc / M.Sc)", "field": "course", "op": "in", "value": ["B.Sc", "M.Sc"], "weight": 45, "required": True},
                {"id": "c3", "label": "Class 12 Marks >= 90%", "field": "marks_12th", "op": "gte", "value": 90, "weight": 30, "required": True},
            ],
            "required_docs": ["12th Marksheet", "Bonafide Certificate", "Bank Passbook"],
            "featured": 0,
        },
    ]

    for s in scholarships:
        conn.execute(
            """
            INSERT INTO scholarships (
                id, name, provider, scheme_category, state_scope, portal_name,
                official_url, submission_mode, degree_levels, courses, fields,
                award_amount, award_display, deadline, verified_source,
                source_domain, renewal_rule, description, criteria_json,
                required_docs, featured, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                s["id"],
                s["name"],
                s["provider"],
                s["scheme_category"],
                s["state_scope"],
                s["portal_name"],
                s["official_url"],
                s["submission_mode"],
                json.dumps(s["degree_levels"]),
                json.dumps(s["courses"]),
                json.dumps(s["fields"]),
                s["award_amount"],
                s["award_display"],
                s["deadline"],
                s["verified_source"],
                s["source_domain"],
                s["renewal_rule"],
                s["description"],
                json.dumps(s["criteria"]),
                json.dumps(s["required_docs"]),
                s["featured"],
                now,
            ),
        )
    conn.commit()
