from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "scholarfind.db"
UPLOAD_DIR = BASE_DIR / "uploads"

SCHEMA_VERSION = "india_v2"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def future_date_iso(days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%d")


def past_iso(hours: int = 0, minutes: int = 0) -> str:
    return (
        datetime.now(timezone.utc) - timedelta(hours=hours, minutes=minutes)
    ).replace(microsecond=0).isoformat()


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    with get_connection() as conn:
        # Check schema version; rebuild cleanly if migrating from pre-India prototype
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
                DROP TABLE IF EXISTS documents;
                DROP TABLE IF EXISTS scholarships;
                DROP TABLE IF EXISTS student_profile;
                DROP TABLE IF EXISTS schema_meta;
                """
            )

        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS schema_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS student_profile (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                full_name TEXT NOT NULL,
                email TEXT NOT NULL,
                nationality TEXT NOT NULL,
                state TEXT NOT NULL,
                district TEXT NOT NULL,
                college TEXT NOT NULL,
                institution_type TEXT NOT NULL,
                institution_recognition TEXT NOT NULL,
                degree_level TEXT NOT NULL,
                course TEXT NOT NULL,
                branch TEXT NOT NULL,
                academic_year INTEGER NOT NULL,
                semester TEXT NOT NULL,
                marks_10th REAL NOT NULL,
                marks_12th REAL NOT NULL,
                cgpa REAL NOT NULL,
                family_income_inr INTEGER NOT NULL,
                community_category TEXT NOT NULL,
                gender TEXT NOT NULL,
                disability_status TEXT NOT NULL DEFAULT '',
                first_graduate TEXT NOT NULL DEFAULT '',
                special_category TEXT NOT NULL DEFAULT '',
                certificates_available TEXT NOT NULL,
                achievements TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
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
                saved INTEGER NOT NULL DEFAULT 0,
                featured INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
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
                notes TEXT NOT NULL DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS applications (
                id TEXT PRIMARY KEY,
                scholarship_id TEXT NOT NULL UNIQUE,
                status TEXT NOT NULL,
                progress INTEGER NOT NULL,
                portal_reference TEXT NOT NULL DEFAULT '',
                submitted_at TEXT NOT NULL DEFAULT '',
                next_action TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                checklist_json TEXT NOT NULL,
                timeline_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (scholarship_id) REFERENCES scholarships(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS autopilot_config (
                id INTEGER PRIMARY KEY CHECK (id = 1),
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
                last_scan_at TEXT NOT NULL,
                next_scan_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS agent_tasks (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                task_type TEXT NOT NULL,
                scholarship_id TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL,
                payload_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL,
                resolved_at TEXT NOT NULL DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS agent_logs (
                id TEXT PRIMARY KEY,
                action_type TEXT NOT NULL,
                action_title TEXT NOT NULL,
                scholarship_name TEXT NOT NULL DEFAULT '',
                scholarship_id TEXT NOT NULL DEFAULT '',
                detail TEXT NOT NULL,
                execution_status TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )

        existing_profile = conn.execute("SELECT COUNT(*) FROM student_profile").fetchone()[0]
        if existing_profile == 0:
            conn.execute(
                "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('version', ?)",
                (SCHEMA_VERSION,),
            )
            _seed_data(conn)


def _seed_data(conn: sqlite3.Connection) -> None:
    now = utc_now_iso()

    conn.execute(
        """
        INSERT INTO student_profile (
            id, full_name, email, nationality, state, district, college,
            institution_type, institution_recognition, degree_level, course,
            branch, academic_year, semester, marks_10th, marks_12th, cgpa,
            family_income_inr, community_category, gender, disability_status,
            first_graduate, special_category, certificates_available,
            achievements, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            1,
            "Kavya Natarajan",
            "kavya.natarajan@annauniv.edu.in",
            "Indian",
            "Tamil Nadu",
            "Chennai",
            "College of Engineering, Guindy (Anna University)",
            "Government",
            "UGC / AICTE Recognized",
            "UG",
            "B.E.",
            "Computer Science and Engineering",
            2,
            "Semester 4",
            94.2,
            91.8,
            8.92,
            220000,
            "BC",
            "Female",
            "None",
            "Yes",
            "",
            json.dumps(
                [
                    "Income Certificate",
                    "Community Certificate",
                    "First Graduate Certificate",
                    "Bonafide Certificate",
                    "10th Marksheet",
                    "12th Marksheet",
                    "Bank Passbook",
                ]
            ),
            "Department Top 5% Rank Holder (Semester 3); Smart India Hackathon Regional Finalist",
            now,
        ),
    )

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
            "saved": 1,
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
            "saved": 1,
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
            "saved": 1,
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
            "saved": 0,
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
            "saved": 1,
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
            "saved": 0,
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
            "saved": 0,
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
            "saved": 0,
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
            "saved": 0,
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
            "saved": 0,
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
            "saved": 0,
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
            "saved": 0,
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
            "saved": 0,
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
                required_docs, saved, featured, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                s["saved"],
                s["featured"],
                now,
            ),
        )

    docs = [
        {
            "id": "doc-12th",
            "title": "Class 12 / HSC Marksheet (Tamil Nadu State Board)",
            "category": "12th Marksheet",
            "file_name": "Kavya_Natarajan_HSC_Marksheet.pdf",
            "file_size": 392400,
            "mime_type": "application/pdf",
            "content_preview": "Directorate of Government Examinations, Tamil Nadu — Higher Secondary Certificate\nCandidate: Kavya Natarajan\nPercentage: 91.8% (551 / 600)\nMathematics: 96 | Physics: 92 | Chemistry: 90 | Computer Science: 97",
            "verification_state": "Verified",
            "expiry_date": "",
            "uploaded_at": past_iso(hours=72),
            "notes": "Verified against DigiLocker academic record.",
        },
        {
            "id": "doc-10th",
            "title": "Class 10 / SSLC Certificate & Marksheet",
            "category": "10th Marksheet",
            "file_name": "Kavya_Natarajan_SSLC_Record.pdf",
            "file_size": 318000,
            "mime_type": "application/pdf",
            "content_preview": "Tamil Nadu SSLC Board Examination Record\nCandidate: Kavya Natarajan\nAggregate Percentage: 94.2% (471 / 500)\nStatus: Passed in First Attempt",
            "verification_state": "Verified",
            "expiry_date": "",
            "uploaded_at": past_iso(hours=96),
            "notes": "Required for AICTE Pragati and FFE verification.",
        },
        {
            "id": "doc-income",
            "title": "Revenue Dept. Family Annual Income Certificate",
            "category": "Income Certificate",
            "file_name": "TN_eSevai_Income_Cert_2026.pdf",
            "file_size": 244100,
            "mime_type": "application/pdf",
            "content_preview": "Government of Tamil Nadu — Revenue Department (e-Sevai)\nCertified Annual Family Income: ₹2,20,000\nDistrict: Chennai\nSigned digitally by Tahsildar.",
            "verification_state": "Verified",
            "expiry_date": future_date_iso(45),
            "uploaded_at": past_iso(hours=40),
            "notes": "Valid for FY 2026-27 NSP & TN SSP schemes; renew within 45 days.",
        },
        {
            "id": "doc-community",
            "title": "Tamil Nadu Community Certificate (BC)",
            "category": "Community Certificate",
            "file_name": "TN_Community_Certificate_BC.pdf",
            "file_size": 215000,
            "mime_type": "application/pdf",
            "content_preview": "Government of Tamil Nadu — Community Certificate\nHolder: Kavya Natarajan\nCategory: Backward Class (BC)\nIssued via e-Sevai Portal.",
            "verification_state": "Verified",
            "expiry_date": "",
            "uploaded_at": past_iso(hours=80),
            "notes": "Digitally verified by Revenue Authority.",
        },
        {
            "id": "doc-first-grad",
            "title": "First-Generation Graduate Certificate",
            "category": "First Graduate Certificate",
            "file_name": "TN_First_Graduate_Cert.pdf",
            "file_size": 198400,
            "mime_type": "application/pdf",
            "content_preview": "Government of Tamil Nadu — First Graduate Certificate\nConfirms applicant is the first graduate in the family eligible for professional degree tuition fee concession.",
            "verification_state": "Verified",
            "expiry_date": "",
            "uploaded_at": past_iso(hours=64),
            "notes": "Verified for Anna University tuition waiver.",
        },
        {
            "id": "doc-bonafide",
            "title": "Bonafide Student Certificate (CEG Anna University)",
            "category": "Bonafide Certificate",
            "file_name": "CEG_Bonafide_Sem4_2026.pdf",
            "file_size": 182300,
            "mime_type": "application/pdf",
            "content_preview": "College of Engineering, Guindy — Anna University, Chennai\nBonafide Certificate: Kavya Natarajan is a regular student of B.E. Computer Science and Engineering (Year 2 / Semester 4).",
            "verification_state": "Verified",
            "expiry_date": future_date_iso(120),
            "uploaded_at": past_iso(hours=24),
            "notes": "Signed by Dean & College Nodal Officer.",
        },
        {
            "id": "doc-passbook",
            "title": "Bank Passbook Front Page (NPCI / Aadhaar Seeded)",
            "category": "Bank Passbook",
            "file_name": "SBI_Student_Account_Passbook_Masked.pdf",
            "file_size": 274000,
            "mime_type": "application/pdf",
            "content_preview": "Protected Bank Record (Account No. masked XXXX-XXXX-4821)\nIFSC: SBIN0006463 (Guindy Campus Branch)\nDBT / Aadhaar Seeding: Confirmed Active for PFMS Transfers.",
            "verification_state": "Verified",
            "expiry_date": "",
            "uploaded_at": past_iso(hours=16),
            "notes": "Account number masked for privacy; DBT seeding verified for NSP.",
        },
        {
            "id": "doc-admission",
            "title": "TNEA Counseling Allotment & Admission Proof",
            "category": "Admission Proof",
            "file_name": "TNEA_2025_CEG_Allotment_Order.pdf",
            "file_size": 308500,
            "mime_type": "application/pdf",
            "content_preview": "Directorate of Technical Education (DoTE), Tamil Nadu\nAllotted Institution: College of Engineering, Guindy (Anna University)\nCourse: B.E. Computer Science and Engineering (Government Quota).",
            "verification_state": "Verified",
            "expiry_date": "",
            "uploaded_at": past_iso(hours=30),
            "notes": "Verified Government Quota admission order.",
        },
        {
            "id": "doc-aadhaar",
            "title": "Masked Aadhaar / VID Confirmation (For NSP OTR Only)",
            "category": "Aadhaar",
            "file_name": "Masked_Aadhaar_VID_NSP.pdf",
            "file_size": 164200,
            "mime_type": "application/pdf",
            "content_preview": "Protected Identity Document (Aadhaar digits masked XXXX-XXXX-9104)\nStored privately in encrypted local vault strictly for NSP One-Time Registration (OTR) e-KYC.",
            "verification_state": "Verified",
            "expiry_date": "",
            "uploaded_at": past_iso(hours=36),
            "notes": "Masked VID stored privately; never exposed publicly.",
        },
        {
            "id": "doc-sem3",
            "title": "Anna University Semester 3 Marksheet",
            "category": "Semester Marksheets",
            "file_name": "AnnaUniv_Sem3_GradeSheet.pdf",
            "file_size": 228000,
            "mime_type": "application/pdf",
            "content_preview": "Anna University Chennai — Semester 3 Statement of Grades\nSGPA: 9.04 | Cumulative CGPA: 8.92 | Arrears: Nil.",
            "verification_state": "Pending Review",
            "expiry_date": "",
            "uploaded_at": past_iso(hours=12),
            "notes": "Awaiting provisional controller seal confirmation for TN SSP upload.",
        },
    ]

    for d in docs:
        conn.execute(
            """
            INSERT INTO documents (
                id, title, category, file_name, file_size, mime_type,
                content_preview, stored_path, verification_state, expiry_date,
                uploaded_at, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                d["id"],
                d["title"],
                d["category"],
                d["file_name"],
                d["file_size"],
                d["mime_type"],
                d["content_preview"],
                "",
                d["verification_state"],
                d["expiry_date"],
                d["uploaded_at"],
                d["notes"],
            ),
        )

    applications = [
        {
            "id": "app-pragati",
            "scholarship_id": "sch-aicte-pragati",
            "status": "Ready for Manual Portal Submission",
            "progress": 86,
            "portal_reference": "",
            "submitted_at": "",
            "next_action": "Upload Admission Proof & Aadhaar on scholarships.gov.in (manual NSP submission required)",
            "notes": "NSP does not support automated API filing; complete OTR login on scholarships.gov.in using prepared checklist.",
            "checklist": [
                {"id": "chk-1", "label": "Confirm AICTE Pragati eligibility & ₹8,00,000 income cap", "category": "Eligibility", "completed": True},
                {"id": "chk-2", "label": "Attach 10th & 12th Marksheets", "category": "12th Marksheet", "completed": True},
                {"id": "chk-3", "label": "Attach Verified e-Sevai Income Certificate (₹2,20,000)", "category": "Income Certificate", "completed": True},
                {"id": "chk-4", "label": "Attach CEG Bonafide Certificate", "category": "Bonafide Certificate", "completed": True},
                {"id": "chk-5", "label": "Confirm Bank Passbook DBT Seeding", "category": "Bank Passbook", "completed": True},
                {"id": "chk-6", "label": "Upload TNEA Admission Proof & Aadhaar on NSP Portal", "category": "Admission Proof", "completed": False},
                {"id": "chk-7", "label": "Submit manually on scholarships.gov.in & record NSP Application ID", "category": "Manual Submission", "completed": False},
            ],
            "timeline": [
                {"stage": "Scheme Verified", "date": future_date_iso(-8), "status": "completed", "detail": "Matched AICTE Pragati criteria on National Scholarship Portal (NSP)."},
                {"stage": "Eligibility Confirmed", "date": future_date_iso(-6), "status": "completed", "detail": "Female + B.E. + ₹2,20,000 income verified (100% eligible)."},
                {"stage": "Documents Assembled", "date": future_date_iso(-2), "status": "current", "detail": "5 of 7 checklist items ready; Admission Proof pending upload."},
                {"stage": "Manual Portal Submission", "date": future_date_iso(18), "status": "upcoming", "detail": "Student must log in to scholarships.gov.in and submit manually."},
            ],
        },
        {
            "id": "app-tn-first-grad",
            "scholarship_id": "sch-tn-first-grad",
            "status": "Documents Ready",
            "progress": 67,
            "portal_reference": "",
            "submitted_at": "",
            "next_action": "Attach Domicile Certificate & submit via TN SSP / College Nodal Officer",
            "notes": "First Graduate Certificate and Community Certificate verified.",
            "checklist": [
                {"id": "chk-1", "label": "Confirm Tamil Nadu domicile & First Graduate status", "category": "Eligibility", "completed": True},
                {"id": "chk-2", "label": "Attach First Graduate Certificate", "category": "First Graduate Certificate", "completed": True},
                {"id": "chk-3", "label": "Attach BC Community Certificate & 12th Marksheet", "category": "Community Certificate", "completed": True},
                {"id": "chk-4", "label": "Attach Domicile / Nativity Certificate", "category": "Domicile Certificate", "completed": False},
                {"id": "chk-5", "label": "Attach TNEA Allotment / Admission Proof", "category": "Admission Proof", "completed": False},
                {"id": "chk-6", "label": "Complete manual verification at TN SSP & college office", "category": "Manual Submission", "completed": False},
            ],
            "timeline": [
                {"stage": "Scheme Verified", "date": future_date_iso(-10), "status": "completed", "detail": "Verified on ssp.tn.gov.in for B.E. Engineering."},
                {"stage": "Certificates Checked", "date": future_date_iso(-4), "status": "completed", "detail": "First Graduate & Community certificates verified."},
                {"stage": "Remaining Documents", "date": future_date_iso(5), "status": "current", "detail": "Add Domicile Certificate & TNEA Admission Proof to Vault."},
                {"stage": "Manual Portal Submission", "date": future_date_iso(14), "status": "upcoming", "detail": "Submit through Tamil Nadu SSP and college nodal desk."},
            ],
        },
        {
            "id": "app-ffe",
            "scholarship_id": "sch-ffe-india",
            "status": "Drafting",
            "progress": 50,
            "portal_reference": "",
            "submitted_at": "",
            "next_action": "Upload scanned Signature & Admission Proof, then apply on ffe.org",
            "notes": "91.8% Class 12 score and ₹2,20,000 income satisfy FFE Engineering requirements.",
            "checklist": [
                {"id": "chk-1", "label": "Verify B.E. course, 12th >= 70%, income <= ₹3,00,000", "category": "Eligibility", "completed": True},
                {"id": "chk-2", "label": "Attach 10th, 12th Marksheets & Income Certificate", "category": "12th Marksheet", "completed": True},
                {"id": "chk-3", "label": "Attach Bonafide Certificate", "category": "Bonafide Certificate", "completed": True},
                {"id": "chk-4", "label": "Upload Student Signature scan", "category": "Signature", "completed": False},
                {"id": "chk-5", "label": "Upload TNEA Admission Proof", "category": "Admission Proof", "completed": False},
                {"id": "chk-6", "label": "Submit manually on ffe.org portal", "category": "Manual Submission", "completed": False},
            ],
            "timeline": [
                {"stage": "Scheme Verified", "date": future_date_iso(-5), "status": "completed", "detail": "Verified official NGO engineering trust criteria."},
                {"stage": "Document Checklist Active", "date": future_date_iso(-1), "status": "current", "detail": "Upload Signature and Admission Proof before filing on ffe.org."},
                {"stage": "Manual Portal Submission", "date": future_date_iso(30), "status": "upcoming", "detail": "Complete online form at ffe.org and facilitator verification."},
            ],
        },
    ]

    for a in applications:
        conn.execute(
            """
            INSERT INTO applications (
                id, scholarship_id, status, progress, portal_reference, submitted_at,
                next_action, notes, checklist_json, timeline_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                a["id"],
                a["scholarship_id"],
                a["status"],
                a["progress"],
                a["portal_reference"],
                a["submitted_at"],
                a["next_action"],
                a["notes"],
                json.dumps(a["checklist"]),
                json.dumps(a["timeline"]),
                now,
            ),
        )

    conn.execute(
        """
        INSERT INTO autopilot_config (
            id, active, min_award, target_degrees, preferred_sources, auto_discovery,
            auto_eligibility, auto_doc_check, auto_prepare_checklist,
            deadline_alert_days, scan_cadence, last_scan_at, next_scan_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            1,
            1,
            15000,
            json.dumps(["UG"]),
            json.dumps(["Government of India", "State Government", "Private & CSR", "NGO & Trust"]),
            1,
            1,
            1,
            1,
            30,
            "Every 6 hours",
            past_iso(hours=1, minutes=45),
            (datetime.now(timezone.utc) + timedelta(hours=4, minutes=15)).replace(microsecond=0).isoformat(),
        ),
    )

    tasks = [
        {
            "id": "task-tn-bcmbc-prep",
            "title": "Prepare Checklist for Tamil Nadu BC / MBC / DNC Post-Matric Scheme",
            "description": "Autopilot verified 100% eligibility (Tamil Nadu domicile, BC category, ₹2,20,000 income <= ₹2,50,000 cap) with 22 days before deadline. Approve to initialize checklist for manual TN SSP filing.",
            "task_type": "application",
            "scholarship_id": "sch-tn-bcmbc",
            "status": "awaiting_approval",
            "payload": {"scholarship_id": "sch-tn-bcmbc", "action": "create_application"},
            "created_at": past_iso(hours=1, minutes=20),
            "resolved_at": "",
        },
        {
            "id": "task-hdfc-bookmark",
            "title": "Shortlist HDFC Bank Parivartan's ECSS Programme (₹75,000)",
            "description": "Meets ₹2,50,000 income cap and 55%+ HSC requirement. Approve to save to shortlist and sync Document Vault checklist.",
            "task_type": "discovery",
            "scholarship_id": "sch-hdfc-ecss",
            "status": "awaiting_approval",
            "payload": {"scholarship_id": "sch-hdfc-ecss", "action": "save_scholarship"},
            "created_at": past_iso(hours=2, minutes=10),
            "resolved_at": "",
        },
        {
            "id": "task-sem3-verify",
            "title": "Verify Semester 3 Marksheet Seal for TN SSP Upload",
            "description": "AnnaUniv_Sem3_GradeSheet.pdf is currently Pending Review. Approve once verified against Anna University portal for BC/MBC/DNC Post-Matric submission.",
            "task_type": "document",
            "scholarship_id": "sch-tn-bcmbc",
            "status": "awaiting_approval",
            "payload": {"document_id": "doc-sem3", "action": "verify_document"},
            "created_at": past_iso(hours=3),
            "resolved_at": "",
        },
        {
            "id": "task-csss-checked",
            "title": "Linked HSC & Income Certificates to NSP Central Sector Packet",
            "description": "Verified 91.8% HSC marks against the 80% CSSS threshold and ₹2,20,000 income against the ₹4,50,000 cap.",
            "task_type": "eligibility",
            "scholarship_id": "sch-nsp-csss",
            "status": "completed",
            "payload": {},
            "created_at": past_iso(hours=5),
            "resolved_at": past_iso(hours=5),
        },
    ]

    for t in tasks:
        conn.execute(
            """
            INSERT INTO agent_tasks (
                id, title, description, task_type, scholarship_id,
                status, payload_json, created_at, resolved_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                t["id"],
                t["title"],
                t["description"],
                t["task_type"],
                t["scholarship_id"],
                t["status"],
                json.dumps(t["payload"]),
                t["created_at"],
                t["resolved_at"],
            ),
        )

    logs = [
        {
            "id": "log-1",
            "action_type": "Autopilot Scan",
            "action_title": "Completed Indian scholarship & portal sweep",
            "scholarship_name": "13 Indian Schemes",
            "scholarship_id": "",
            "detail": "Evaluated NSP, AICTE, UGC, Tamil Nadu SSP, CSR, and NGO schemes against Tamil Nadu UG B.E. profile (₹2,20,000 annual income).",
            "execution_status": "Completed",
            "created_at": past_iso(hours=1, minutes=45),
        },
        {
            "id": "log-2",
            "action_type": "Eligibility Checked",
            "action_title": "Confirmed 100% match for TN BC/MBC/DNC Post-Matric",
            "scholarship_name": "Tamil Nadu BC / MBC / DNC Post-Matric Scholarship",
            "scholarship_id": "sch-tn-bcmbc",
            "detail": "Tamil Nadu domicile, BC category, and ₹2,20,000 family income verified; queued checklist preparation for approval.",
            "execution_status": "Needs Action",
            "created_at": past_iso(hours=1, minutes=40),
        },
        {
            "id": "log-3",
            "action_type": "Documents Analyzed",
            "action_title": "Audited Indian Document Vault against NSP & TN SSP requirements",
            "scholarship_name": "AICTE Pragati Scholarship Scheme for Girl Students",
            "scholarship_id": "sch-aicte-pragati",
            "detail": "Income, 10th, 12th, and Bonafide certificates verified; Bank Passbook pending IFSC check and Admission Proof missing.",
            "execution_status": "Flagged",
            "created_at": past_iso(hours=2, minutes=30),
        },
        {
            "id": "log-4",
            "action_type": "Scholarship Investigated",
            "action_title": "Flagged unverified external notice",
            "scholarship_name": "Southern Engineering Alumni Bursary (Unverified Notice)",
            "scholarship_id": "sch-regional-trust-unverified",
            "detail": "Marked 'Not verified' because no official trust registry or verified domain URL was found.",
            "execution_status": "Flagged",
            "created_at": past_iso(hours=4),
        },
        {
            "id": "log-5",
            "action_type": "Scholarship Investigated",
            "action_title": "Marked expired cycle closed",
            "scholarship_name": "INSPIRE Scholarship for Higher Education (Previous Cycle)",
            "scholarship_id": "sch-closed-merit-cycle",
            "detail": "Application deadline passed 6 days ago; automatically classified as Expired.",
            "execution_status": "Completed",
            "created_at": past_iso(hours=6),
        },
    ]

    for log in logs:
        conn.execute(
            """
            INSERT INTO agent_logs (
                id, action_type, action_title, scholarship_name,
                scholarship_id, detail, execution_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                log["id"],
                log["action_type"],
                log["action_title"],
                log["scholarship_name"],
                log["scholarship_id"],
                log["detail"],
                log["execution_status"],
                log["created_at"],
            ),
        )
    conn.commit()
