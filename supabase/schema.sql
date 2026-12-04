-- ScholarFind AI (India) — Idempotent Supabase PostgreSQL Schema, RLS Policies & Seed Data
-- Run this complete script in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Safe to re-run: preserves existing tables, UUID column types, scholarships,
-- saved_scholarships, applications, and existing user profiles.

create extension if not exists pgcrypto;

grant usage on schema public to anon, authenticated;

-- 1. PROFILES TABLE (Strictly isolated per authenticated user via auth.uid())
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  onboarding_completed boolean not null default false,
  full_name text not null default '',
  email text not null default '',
  nationality text not null default 'Indian',
  state text not null default '',
  district text not null default '',
  college text not null default '',
  institution_type text not null default '',
  institution_recognition text not null default '',
  degree_level text not null default '',
  course text not null default '',
  branch text not null default '',
  academic_year integer,
  semester text not null default '',
  marks_10th double precision,
  marks_12th double precision,
  cgpa double precision,
  family_income_inr integer,
  community_category text not null default '',
  gender text not null default '',
  disability_status text not null default '',
  first_graduate text not null default '',
  special_category text not null default '',
  certificates_available jsonb not null default '[]'::jsonb,
  achievements text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists onboarding_completed boolean not null default false;
alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists nationality text not null default 'Indian';
alter table public.profiles add column if not exists state text not null default '';
alter table public.profiles add column if not exists district text not null default '';
alter table public.profiles add column if not exists college text not null default '';
alter table public.profiles add column if not exists institution_type text not null default '';
alter table public.profiles add column if not exists institution_recognition text not null default '';
alter table public.profiles add column if not exists degree_level text not null default '';
alter table public.profiles add column if not exists course text not null default '';
alter table public.profiles add column if not exists branch text not null default '';
alter table public.profiles add column if not exists academic_year integer;
alter table public.profiles add column if not exists semester text not null default '';
alter table public.profiles add column if not exists marks_10th double precision;
alter table public.profiles add column if not exists marks_12th double precision;
alter table public.profiles add column if not exists cgpa double precision;
alter table public.profiles add column if not exists family_income_inr integer;
alter table public.profiles add column if not exists community_category text not null default '';
alter table public.profiles add column if not exists gender text not null default '';
alter table public.profiles add column if not exists disability_status text not null default '';
alter table public.profiles add column if not exists first_graduate text not null default '';
alter table public.profiles add column if not exists special_category text not null default '';
alter table public.profiles add column if not exists certificates_available jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists achievements text not null default '';
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

alter table public.profiles enable row level security;
revoke all on public.profiles from anon;
grant select, insert, update on public.profiles to authenticated;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Trigger to auto-create profile row upon Supabase Auth registration
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, nationality, onboarding_completed, updated_at)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, ''), '@', 1),
      'Student'
    ),
    coalesce(new.email, ''),
    'Indian',
    false,
    now()
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill missing profile rows for any existing authenticated users
insert into public.profiles (id, full_name, email, nationality, onboarding_completed, updated_at)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(u.email, ''), '@', 1),
    'Student'
  ),
  coalesce(u.email, ''),
  'Indian',
  false,
  now()
from auth.users u
on conflict (id) do nothing;


-- 2. SCHOLARSHIPS CATALOG TABLE (UUID primary key; public read, service write only)
create table if not exists public.scholarships (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  provider text not null default '',
  scheme_category text not null default '',
  state_scope text not null default 'All India',
  portal_name text not null default '',
  official_url text not null default '',
  submission_mode text not null default '',
  degree_levels jsonb not null default '[]'::jsonb,
  courses jsonb not null default '[]'::jsonb,
  fields jsonb not null default '[]'::jsonb,
  award_amount integer not null default 0,
  award_display text not null default '',
  deadline text not null default '',
  verified_source boolean not null default true,
  source_domain text not null default '',
  renewal_rule text not null default '',
  description text not null default '',
  criteria jsonb not null default '[]'::jsonb,
  required_docs jsonb not null default '[]'::jsonb,
  featured boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.scholarships alter column id set default gen_random_uuid();
alter table public.scholarships add column if not exists name text not null default '';
alter table public.scholarships add column if not exists provider text not null default '';
alter table public.scholarships add column if not exists scheme_category text not null default '';
alter table public.scholarships add column if not exists state_scope text not null default 'All India';
alter table public.scholarships add column if not exists portal_name text not null default '';
alter table public.scholarships add column if not exists official_url text not null default '';
alter table public.scholarships add column if not exists submission_mode text not null default '';
alter table public.scholarships add column if not exists degree_levels jsonb not null default '[]'::jsonb;
alter table public.scholarships add column if not exists courses jsonb not null default '[]'::jsonb;
alter table public.scholarships add column if not exists fields jsonb not null default '[]'::jsonb;
alter table public.scholarships add column if not exists award_amount integer not null default 0;
alter table public.scholarships add column if not exists award_display text not null default '';
alter table public.scholarships add column if not exists deadline text not null default '';
alter table public.scholarships add column if not exists verified_source boolean not null default true;
alter table public.scholarships add column if not exists source_domain text not null default '';
alter table public.scholarships add column if not exists renewal_rule text not null default '';
alter table public.scholarships add column if not exists description text not null default '';
alter table public.scholarships add column if not exists criteria jsonb not null default '[]'::jsonb;
alter table public.scholarships add column if not exists required_docs jsonb not null default '[]'::jsonb;
alter table public.scholarships add column if not exists featured boolean not null default false;
alter table public.scholarships add column if not exists created_at timestamptz not null default now();

alter table public.scholarships enable row level security;
revoke all on public.scholarships from anon, authenticated;
grant select on public.scholarships to anon, authenticated;

drop policy if exists "Scholarships are publicly readable" on public.scholarships;
create policy "Scholarships are publicly readable"
  on public.scholarships for select
  to anon, authenticated
  using (true);


-- 3. SAVED SCHOLARSHIPS TABLE (UUID keys, strictly isolated via auth.uid())
create table if not exists public.saved_scholarships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scholarship_id uuid not null references public.scholarships(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, scholarship_id)
);

alter table public.saved_scholarships alter column id set default gen_random_uuid();
alter table public.saved_scholarships add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.saved_scholarships add column if not exists scholarship_id uuid references public.scholarships(id) on delete cascade;
alter table public.saved_scholarships add column if not exists created_at timestamptz not null default now();

create unique index if not exists idx_saved_scholarships_user_scheme
  on public.saved_scholarships (user_id, scholarship_id);

alter table public.saved_scholarships enable row level security;
revoke all on public.saved_scholarships from anon;
grant select, insert, delete on public.saved_scholarships to authenticated;

drop policy if exists "Users can view own saved scholarships" on public.saved_scholarships;
create policy "Users can view own saved scholarships"
  on public.saved_scholarships for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own saved scholarships" on public.saved_scholarships;
create policy "Users can insert own saved scholarships"
  on public.saved_scholarships for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own saved scholarships" on public.saved_scholarships;
create policy "Users can delete own saved scholarships"
  on public.saved_scholarships for delete
  to authenticated
  using (auth.uid() = user_id);


-- 4. APPLICATIONS TABLE (UUID keys, strictly isolated via auth.uid())
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scholarship_id uuid not null references public.scholarships(id) on delete cascade,
  status text not null default 'Drafting',
  progress integer not null default 0,
  portal_reference text not null default '',
  submitted_at text not null default '',
  next_action text not null default '',
  notes text not null default '',
  checklist jsonb not null default '[]'::jsonb,
  timeline jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, scholarship_id)
);

alter table public.applications alter column id set default gen_random_uuid();
alter table public.applications add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.applications add column if not exists scholarship_id uuid references public.scholarships(id) on delete cascade;
alter table public.applications add column if not exists status text not null default 'Drafting';
alter table public.applications add column if not exists progress integer not null default 0;
alter table public.applications add column if not exists portal_reference text not null default '';
alter table public.applications add column if not exists submitted_at text not null default '';
alter table public.applications add column if not exists next_action text not null default '';
alter table public.applications add column if not exists notes text not null default '';
alter table public.applications add column if not exists checklist jsonb not null default '[]'::jsonb;
alter table public.applications add column if not exists timeline jsonb not null default '[]'::jsonb;
alter table public.applications add column if not exists created_at timestamptz not null default now();
alter table public.applications add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_applications_user_scheme
  on public.applications (user_id, scholarship_id);

alter table public.applications enable row level security;
revoke all on public.applications from anon;
grant select, insert, update, delete on public.applications to authenticated;

drop policy if exists "Users can view own applications" on public.applications;
create policy "Users can view own applications"
  on public.applications for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own applications" on public.applications;
create policy "Users can insert own applications"
  on public.applications for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own applications" on public.applications;
create policy "Users can update own applications"
  on public.applications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own applications" on public.applications;
create policy "Users can delete own applications"
  on public.applications for delete
  to authenticated
  using (auth.uid() = user_id);


-- 5. DOCUMENTS VAULT TABLE & PRIVATE STORAGE (See supabase/document_vault_security.sql for full migration)
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text not null,
  file_name text not null default 'document.pdf',
  file_size integer not null default 0,
  mime_type text not null default 'application/pdf',
  storage_path text not null default '',
  content_preview text not null default '',
  verification_state text not null default 'Pending Review',
  expiry_date text not null default '',
  uploaded_at timestamptz not null default now(),
  notes text not null default ''
);

alter table public.documents add column if not exists storage_path text not null default '';

alter table public.documents enable row level security;
revoke all on public.documents from anon;
grant select, insert, update, delete on public.documents to authenticated;

drop policy if exists "Users can view own documents" on public.documents;
create policy "Users can view own documents"
  on public.documents for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own documents" on public.documents;
create policy "Users can insert own documents"
  on public.documents for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own documents" on public.documents;
create policy "Users can update own documents"
  on public.documents for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own documents" on public.documents;
create policy "Users can delete own documents"
  on public.documents for delete
  to authenticated
  using (auth.uid() = user_id);


-- 6. AUTOPILOT CONFIG, TASKS & AGENT ACTIVITY LOGS (Per-user isolated workspace tables)
create table if not exists public.autopilot_config (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  min_award integer not null default 10000,
  target_degrees jsonb not null default '["UG","PG","Diploma"]'::jsonb,
  preferred_sources jsonb not null default '["Government of India","State Government","Private & CSR","NGO & Trust"]'::jsonb,
  auto_discovery boolean not null default true,
  auto_eligibility boolean not null default true,
  auto_doc_check boolean not null default true,
  auto_prepare_checklist boolean not null default true,
  deadline_alert_days integer not null default 30,
  scan_cadence text not null default 'Every 6 hours',
  last_scan_at text not null default '',
  next_scan_at text not null default ''
);

alter table public.autopilot_config enable row level security;
revoke all on public.autopilot_config from anon;
grant select, insert, update on public.autopilot_config to authenticated;

drop policy if exists "Users can view own autopilot config" on public.autopilot_config;
create policy "Users can view own autopilot config"
  on public.autopilot_config for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own autopilot config" on public.autopilot_config;
create policy "Users can insert own autopilot config"
  on public.autopilot_config for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own autopilot config" on public.autopilot_config;
create policy "Users can update own autopilot config"
  on public.autopilot_config for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);


create table if not exists public.agent_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  task_type text not null default 'application',
  scholarship_id text not null default '',
  status text not null default 'awaiting_approval',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  resolved_at text not null default ''
);

alter table public.agent_tasks enable row level security;
revoke all on public.agent_tasks from anon;
grant select, insert, update, delete on public.agent_tasks to authenticated;

drop policy if exists "Users can manage own agent tasks" on public.agent_tasks;
create policy "Users can manage own agent tasks"
  on public.agent_tasks for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);


create table if not exists public.agent_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action_type text not null,
  action_title text not null,
  scholarship_name text not null default '',
  scholarship_id text not null default '',
  detail text not null default '',
  execution_status text not null default 'Completed',
  created_at timestamptz not null default now()
);

alter table public.agent_logs enable row level security;
revoke all on public.agent_logs from anon;
grant select, insert on public.agent_logs to authenticated;

drop policy if exists "Users can view own agent logs" on public.agent_logs;
create policy "Users can view own agent logs"
  on public.agent_logs for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own agent logs" on public.agent_logs;
create policy "Users can insert own agent logs"
  on public.agent_logs for insert
  to authenticated
  with check (auth.uid() = user_id);


-- 7. SEED CURATED INDIA SCHOLARSHIPS REGISTRY (Valid UUIDs, idempotent, preserves existing rows)
do $$
begin
  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000001'::uuid
       or lower(trim(s.name)) = lower('AICTE Pragati Scholarship Scheme for Girl Students')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000001'::uuid,
      'AICTE Pragati Scholarship Scheme for Girl Students',
      'All India Council for Technical Education (AICTE)',
      'Government of India',
      'All India',
      'National Scholarship Portal (NSP)',
      'https://scholarships.gov.in',
      'Manual submission required on National Scholarship Portal (NSP) with One-Time Registration (OTR)',
      '["UG","Diploma"]'::jsonb,
      '["B.E.","B.Tech","Polytechnic"]'::jsonb,
      '["Engineering","Technical"]'::jsonb,
      50000,
      '₹50,000 / year',
      '2026-12-19',
      true,
      'scholarships.gov.in',
      'Renewal requires passing current academic year without backlogs and 75%+ attendance.',
      'Central Government AICTE scheme supporting meritorious girl students admitted to first/second year (lateral entry) of AICTE-approved technical degree or diploma courses.',
      '[{"id":"c1","label":"Indian Nationality","field":"nationality","op":"eq","value":"Indian","weight":20,"required":true},{"id":"c2","label":"Female Applicant","field":"gender","op":"eq","value":"Female","weight":20,"required":true},{"id":"c3","label":"Technical Degree / Diploma (B.E., B.Tech, Polytechnic)","field":"course","op":"in","value":["B.E.","B.Tech","Polytechnic"],"weight":25,"required":true},{"id":"c4","label":"Annual Family Income <= ₹8,00,000","field":"family_income_inr","op":"lte","value":800000,"weight":20,"required":true},{"id":"c5","label":"AICTE / UGC Recognized Institution","field":"institution_recognition","op":"in","value":["UGC / AICTE Recognized","AICTE Approved"],"weight":15,"required":true}]'::jsonb,
      '["Aadhaar","10th Marksheet","12th Marksheet","Income Certificate","Admission Proof","Bonafide Certificate","Bank Passbook"]'::jsonb,
      true
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000002'::uuid
       or lower(trim(s.name)) = lower('Central Sector Scheme of Scholarship (CSSS)')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000002'::uuid,
      'Central Sector Scheme of Scholarship (CSSS)',
      'Ministry of Education, Government of India',
      'Government of India',
      'All India',
      'National Scholarship Portal (NSP)',
      'https://scholarships.gov.in',
      'Manual submission required on National Scholarship Portal (NSP) and institute nodal verification',
      '["UG","PG"]'::jsonb,
      '["B.E.","B.Tech","B.Sc","B.Com","B.A.","MBBS","M.E. / M.Tech","M.Sc"]'::jsonb,
      '["Engineering","Science","Commerce","Arts","Medical"]'::jsonb,
      20000,
      '₹12,000 – ₹20,000 / year',
      '2026-12-27',
      true,
      'scholarships.gov.in',
      'Minimum 50% marks and 75% attendance in previous semester/year for annual renewal on NSP.',
      'Department of Higher Education merit-cum-means scholarship for top 20th percentile Class 12 / HSC students pursuing regular UG or PG degrees in India.',
      '[{"id":"c1","label":"Indian Nationality","field":"nationality","op":"eq","value":"Indian","weight":20,"required":true},{"id":"c2","label":"Class 12 / HSC Marks >= 80%","field":"marks_12th","op":"gte","value":80,"weight":30,"required":true},{"id":"c3","label":"Annual Family Income <= ₹4,50,000","field":"family_income_inr","op":"lte","value":450000,"weight":25,"required":true},{"id":"c4","label":"UG or PG Regular Enrollment","field":"degree_level","op":"in","value":["UG","PG"],"weight":15,"required":true},{"id":"c5","label":"Recognized Indian University / College","field":"institution_recognition","op":"in","value":["UGC / AICTE Recognized","AICTE Approved","UGC Recognized"],"weight":10,"required":true}]'::jsonb,
      '["Aadhaar","12th Marksheet","Income Certificate","Bonafide Certificate","Bank Passbook","Passport-size Photograph"]'::jsonb,
      true
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000003'::uuid
       or lower(trim(s.name)) = lower('Tamil Nadu First Graduate Tuition Fee Concession')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000003'::uuid,
      'Tamil Nadu First Graduate Tuition Fee Concession',
      'Department of Higher Education, Govt. of Tamil Nadu',
      'State Government',
      'Tamil Nadu',
      'Tamil Nadu State Scholarship / TNEA Portal',
      'https://ssp.tn.gov.in',
      'Manual verification via Tamil Nadu SSP & College Nodal Officer',
      '["UG"]'::jsonb,
      '["B.E.","B.Tech","MBBS"]'::jsonb,
      '["Engineering","Medical","Professional"]'::jsonb,
      25000,
      '₹25,000 / year Tuition Waiver',
      '2026-12-15',
      true,
      'ssp.tn.gov.in',
      'Continued regular academic promotion verified by college principal each academic year.',
      'State welfare tuition concession for Tamil Nadu domiciled students who are the first graduate in their family entering professional UG courses.',
      '[{"id":"c1","label":"Indian Nationality","field":"nationality","op":"eq","value":"Indian","weight":15,"required":true},{"id":"c2","label":"Tamil Nadu State Domicile","field":"state","op":"eq","value":"Tamil Nadu","weight":25,"required":true},{"id":"c3","label":"First-Generation Graduate Status (Yes)","field":"first_graduate","op":"eq","value":"Yes","weight":35,"required":true},{"id":"c4","label":"Professional UG Course (B.E./B.Tech/MBBS)","field":"course","op":"in","value":["B.E.","B.Tech","MBBS"],"weight":25,"required":true}]'::jsonb,
      '["First Graduate Certificate","Domicile Certificate","Community Certificate","12th Marksheet","Admission Proof","Aadhaar"]'::jsonb,
      true
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000004'::uuid
       or lower(trim(s.name)) = lower('Tamil Nadu BC / MBC / DNC Post-Matric Scholarship')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000004'::uuid,
      'Tamil Nadu BC / MBC / DNC Post-Matric Scholarship',
      'BC, MBC & Minorities Welfare Dept., Govt. of Tamil Nadu',
      'State Government',
      'Tamil Nadu',
      'Tamil Nadu State Scholarship Portal (SSP)',
      'https://ssp.tn.gov.in',
      'Manual submission via TN SSP and college UMIS institutional endorsement',
      '["UG","PG","Diploma","ITI"]'::jsonb,
      '["B.E.","B.Tech","B.Sc","B.Com","B.A.","Polytechnic","ITI"]'::jsonb,
      '["Engineering","Science","Commerce","Arts","Polytechnic"]'::jsonb,
      18000,
      '₹18,000 / year Fee + Maintenance',
      '2026-12-23',
      true,
      'ssp.tn.gov.in',
      'Renewal requires clean academic progression and verified semester attendance.',
      'Post-matric state scholarship reimbursing special fees, exam fees, and maintenance allowance for BC, MBC, and DNC students in Tamil Nadu.',
      '[{"id":"c1","label":"Tamil Nadu State Domicile","field":"state","op":"eq","value":"Tamil Nadu","weight":25,"required":true},{"id":"c2","label":"Community Category (BC / MBC / DNC)","field":"community_category","op":"in","value":["BC","MBC","DNC"],"weight":30,"required":true},{"id":"c3","label":"Annual Family Income <= ₹2,50,000","field":"family_income_inr","op":"lte","value":250000,"weight":30,"required":true},{"id":"c4","label":"Government or Recognized College","field":"institution_type","op":"in","value":["Government","Government-Aided","Private Recognized"],"weight":15,"required":true}]'::jsonb,
      '["Aadhaar","Community Certificate","Income Certificate","Bonafide Certificate","Semester Marksheets","Bank Passbook"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000005'::uuid
       or lower(trim(s.name)) = lower('Foundation for Excellence (FFE) Engineering & Medical Grant')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000005'::uuid,
      'Foundation for Excellence (FFE) Engineering & Medical Grant',
      'Foundation for Excellence India Trust',
      'NGO & Trust',
      'All India',
      'FFE Scholar Portal',
      'https://ffe.org',
      'Manual portal application on ffe.org followed by facilitator interview',
      '["UG"]'::jsonb,
      '["B.E.","B.Tech","MBBS"]'::jsonb,
      '["Engineering","Medical"]'::jsonb,
      50000,
      '₹50,000 / year',
      '2026-12-31',
      true,
      'ffe.org',
      'Maintain CGPA >= 7.0 or equivalent marks and participate in FFE mentorship modules.',
      'National merit-cum-means NGO scholarship supporting financially constrained students enrolled in B.E., B.Tech, and MBBS programs across India.',
      '[{"id":"c1","label":"Indian Nationality","field":"nationality","op":"eq","value":"Indian","weight":15,"required":true},{"id":"c2","label":"Course (B.E. / B.Tech / MBBS)","field":"course","op":"in","value":["B.E.","B.Tech","MBBS"],"weight":25,"required":true},{"id":"c3","label":"Class 12 / HSC Marks >= 70%","field":"marks_12th","op":"gte","value":70,"weight":25,"required":true},{"id":"c4","label":"Annual Family Income <= ₹3,00,000","field":"family_income_inr","op":"lte","value":300000,"weight":35,"required":true}]'::jsonb,
      '["10th Marksheet","12th Marksheet","Admission Proof","Income Certificate","Bonafide Certificate","Bank Passbook","Signature"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000006'::uuid
       or lower(trim(s.name)) = lower('HDFC Bank Parivartan''s ECSS Programme (UG/PG)')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000006'::uuid,
      'HDFC Bank Parivartan''s ECSS Programme (UG/PG)',
      'HDFC Bank CSR Initiative',
      'Private & CSR',
      'All India',
      'HDFC Parivartan Scholarship Portal',
      'https://www.hdfcbankecss.com',
      'Manual online submission through CSR scholarship portal',
      '["UG","PG","Diploma"]'::jsonb,
      '["B.E.","B.Tech","B.Sc","B.Com","B.A.","MBBS","Polytechnic"]'::jsonb,
      '["Engineering","Medical","Science","Commerce","Arts"]'::jsonb,
      75000,
      '₹50,000 – ₹75,000 / year',
      '2027-01-04',
      true,
      'hdfcbankecss.com',
      'One-time annual disbursement; re-application evaluated on latest semester academic record.',
      'CSR merit-cum-means financial assistance supporting students in India facing personal or family financial distress to continue higher education.',
      '[{"id":"c1","label":"Indian Nationality","field":"nationality","op":"eq","value":"Indian","weight":20,"required":true},{"id":"c2","label":"Previous Marks >= 55% (12th / UG)","field":"marks_12th","op":"gte","value":55,"weight":25,"required":true},{"id":"c3","label":"Annual Family Income <= ₹2,50,000","field":"family_income_inr","op":"lte","value":250000,"weight":35,"required":true},{"id":"c4","label":"Recognized Indian College","field":"institution_recognition","op":"in","value":["UGC / AICTE Recognized","AICTE Approved","UGC Recognized"],"weight":20,"required":true}]'::jsonb,
      '["Admission Proof","College ID","Income Certificate","12th Marksheet","Semester Marksheets","Bank Passbook","Passport-size Photograph"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000007'::uuid
       or lower(trim(s.name)) = lower('Reliance Foundation Undergraduate Scholarship')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000007'::uuid,
      'Reliance Foundation Undergraduate Scholarship',
      'Reliance Foundation',
      'Corporate & Foundation',
      'All India',
      'Reliance Foundation Scholarships Portal',
      'https://www.scholarships.reliancefoundation.org',
      'Manual portal application + mandatory online aptitude test',
      '["UG"]'::jsonb,
      '["B.E.","B.Tech","B.Sc","B.Com","B.A."]'::jsonb,
      '["Engineering","Science","Commerce","Arts"]'::jsonb,
      50000,
      '₹50,000 / year (Up to ₹2,00,000)',
      '2027-01-11',
      true,
      'scholarships.reliancefoundation.org',
      'Satisfactory academic progression across UG semesters.',
      'Merit-cum-means national foundation award for 5,000 undergraduate scholars across all streams in recognized Indian colleges.',
      '[{"id":"c1","label":"Indian Resident Citizen","field":"nationality","op":"eq","value":"Indian","weight":20,"required":true},{"id":"c2","label":"First-Year UG Enrollment (Year 1)","field":"academic_year","op":"lte","value":1,"weight":30,"required":true},{"id":"c3","label":"Class 12 / HSC Marks >= 60%","field":"marks_12th","op":"gte","value":60,"weight":25,"required":true},{"id":"c4","label":"Annual Family Income <= ₹15,00,000","field":"family_income_inr","op":"lte","value":1500000,"weight":25,"required":true}]'::jsonb,
      '["10th Marksheet","12th Marksheet","Bonafide Certificate","Income Certificate","Passport-size Photograph","Bank Account Details"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000008'::uuid
       or lower(trim(s.name)) = lower('AICTE Swanath Scholarship Scheme')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000008'::uuid,
      'AICTE Swanath Scholarship Scheme',
      'All India Council for Technical Education (AICTE)',
      'Government of India',
      'All India',
      'National Scholarship Portal (NSP)',
      'https://scholarships.gov.in',
      'Manual submission required on NSP with category supporting certificates',
      '["UG","Diploma"]'::jsonb,
      '["B.E.","B.Tech","Polytechnic"]'::jsonb,
      '["Engineering","Technical"]'::jsonb,
      50000,
      '₹50,000 / year',
      '2026-12-29',
      true,
      'scholarships.gov.in',
      'Annual promotion verification by institution on NSP.',
      'AICTE technical education support for orphans, wards of parents lost to COVID-19, and wards of Armed Forces / Central Paramilitary Forces martyred in action.',
      '[{"id":"c1","label":"Indian Nationality","field":"nationality","op":"eq","value":"Indian","weight":20,"required":true},{"id":"c2","label":"Technical Degree / Diploma Course","field":"course","op":"in","value":["B.E.","B.Tech","Polytechnic"],"weight":25,"required":true},{"id":"c3","label":"Annual Family Income <= ₹8,00,000","field":"family_income_inr","op":"lte","value":800000,"weight":20,"required":true},{"id":"c4","label":"Swanath Eligible Special Category","field":"special_category","op":"non_empty","value":true,"weight":35,"required":true}]'::jsonb,
      '["Aadhaar","10th Marksheet","12th Marksheet","Income Certificate","Bonafide Certificate","Bank Passbook"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000009'::uuid
       or lower(trim(s.name)) = lower('Tamil Nadu Adi Dravidar & Tribal Welfare Post-Matric Scholarship')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000009'::uuid,
      'Tamil Nadu Adi Dravidar & Tribal Welfare Post-Matric Scholarship',
      'Adi Dravidar & Tribal Welfare Dept., Govt. of Tamil Nadu',
      'State Government',
      'Tamil Nadu',
      'Tamil Nadu State Scholarship Portal (SSP)',
      'https://ssp.tn.gov.in',
      'Manual portal application on TN SSP and college verification',
      '["UG","PG","Diploma","ITI"]'::jsonb,
      '["B.E.","B.Tech","B.Sc","B.Com","B.A.","MBBS","Polytechnic","ITI"]'::jsonb,
      '["Engineering","Medical","Science","Commerce","Arts","Polytechnic"]'::jsonb,
      35000,
      'Up to ₹35,000 Fee + Maintenance',
      '2026-12-26',
      true,
      'ssp.tn.gov.in',
      'Minimum 75% attendance and annual promotion verification.',
      'State post-matric scholarship covering compulsory non-refundable tuition fees and monthly maintenance allowance for SC/ST/SCC students in Tamil Nadu.',
      '[{"id":"c1","label":"Tamil Nadu State Domicile","field":"state","op":"eq","value":"Tamil Nadu","weight":25,"required":true},{"id":"c2","label":"Community Category (SC / ST / SCC)","field":"community_category","op":"in","value":["SC","ST","SCC"],"weight":45,"required":true},{"id":"c3","label":"Annual Family Income <= ₹2,50,000","field":"family_income_inr","op":"lte","value":250000,"weight":30,"required":true}]'::jsonb,
      '["Aadhaar","Caste Certificate","Income Certificate","Bonafide Certificate","College ID","Previous Academic Records","Bank Passbook"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000010'::uuid
       or lower(trim(s.name)) = lower('Post-Matric Scholarship for Students with Disabilities')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000010'::uuid,
      'Post-Matric Scholarship for Students with Disabilities',
      'Dept. of Empowerment of Persons with Disabilities (MSJE)',
      'Government of India',
      'All India',
      'National Scholarship Portal (NSP)',
      'https://scholarships.gov.in',
      'Manual submission required on NSP with UDID / Disability Certificate',
      '["UG","PG","Diploma"]'::jsonb,
      '["B.E.","B.Tech","B.Sc","B.Com","B.A.","MBBS","Polytechnic"]'::jsonb,
      '["Engineering","Medical","Science","Commerce","Arts"]'::jsonb,
      42000,
      '₹42,000 Fee + Disability Allowance',
      '2027-01-06',
      true,
      'scholarships.gov.in',
      'Satisfactory academic promotion verified by institution.',
      'Ministry of Social Justice and Empowerment scholarship covering tuition reimbursement, book grant, and assistive allowance for students with benchmark disabilities.',
      '[{"id":"c1","label":"Indian Nationality","field":"nationality","op":"eq","value":"Indian","weight":20,"required":true},{"id":"c2","label":"Benchmark Disability (>= 40%)","field":"disability_status","op":"eq","value":"Yes (40%+ Benchmark)","weight":50,"required":true},{"id":"c3","label":"Annual Family Income <= ₹2,50,000","field":"family_income_inr","op":"lte","value":250000,"weight":30,"required":true}]'::jsonb,
      '["Disability Certificate","Aadhaar","Income Certificate","Bonafide Certificate","Previous Academic Records","Bank Passbook"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000011'::uuid
       or lower(trim(s.name)) = lower('UGC Ishan Uday Special Scholarship (North Eastern Region)')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000011'::uuid,
      'UGC Ishan Uday Special Scholarship (North Eastern Region)',
      'University Grants Commission (UGC)',
      'Government of India',
      'North Eastern States',
      'National Scholarship Portal (NSP) — UGC',
      'https://scholarships.gov.in',
      'Manual submission required on NSP with NER Domicile Certificate',
      '["UG"]'::jsonb,
      '["B.E.","B.Tech","B.Sc","B.Com","B.A.","MBBS"]'::jsonb,
      '["Engineering","Medical","Science","Commerce","Arts"]'::jsonb,
      96000,
      '₹96,000 / year (₹8,000/month)',
      '2027-01-02',
      true,
      'scholarships.gov.in',
      'Continuous regular study without year drop.',
      'UGC special scholarship promoting higher education access for domiciled students of the North Eastern Region enrolled in recognized Indian universities.',
      '[{"id":"c1","label":"North Eastern State Domicile","field":"state","op":"in","value":["Assam","Arunachal Pradesh","Manipur","Meghalaya","Mizoram","Nagaland","Sikkim","Tripura"],"weight":45,"required":true},{"id":"c2","label":"Annual Family Income <= ₹4,50,000","field":"family_income_inr","op":"lte","value":450000,"weight":30,"required":true},{"id":"c3","label":"UG Degree Enrollment","field":"degree_level","op":"eq","value":"UG","weight":25,"required":true}]'::jsonb,
      '["Domicile Certificate","Income Certificate","12th Marksheet","Bonafide Certificate","Aadhaar","Bank Passbook"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000012'::uuid
       or lower(trim(s.name)) = lower('Southern Engineering Alumni Bursary (Unverified Notice)')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000012'::uuid,
      'Southern Engineering Alumni Bursary (Unverified Notice)',
      'Independent Alumni Collective',
      'Private & Trust',
      'Tamil Nadu',
      'External Notice (Unverified)',
      '',
      'Official portal unverified — verify directly with college scholarship cell before sharing documents',
      '["UG"]'::jsonb,
      '["B.E.","B.Tech"]'::jsonb,
      '["Engineering"]'::jsonb,
      30000,
      '₹30,000 (Unverified)',
      '2027-01-15',
      false,
      'Unverified source',
      'Terms not verified from an official trust registry.',
      'Circulated college notice lacking an official verified trust portal or published notification PDF. Highlighted transparently as unverified.',
      '[{"id":"c1","label":"Tamil Nadu Engineering College","field":"state","op":"eq","value":"Tamil Nadu","weight":50,"required":true},{"id":"c2","label":"CGPA >= 8.0","field":"cgpa","op":"gte","value":8.0,"weight":50,"required":true}]'::jsonb,
      '["College ID","Semester Marksheets"]'::jsonb,
      false
    );
  end if;

  if not exists (
    select 1 from public.scholarships s
    where s.id = 'a1000000-0000-4000-8000-000000000013'::uuid
       or lower(trim(s.name)) = lower('INSPIRE Scholarship for Higher Education (Previous Cycle)')
  ) then
    insert into public.scholarships (
      id, name, provider, scheme_category, state_scope, portal_name, official_url, submission_mode,
      degree_levels, courses, fields, award_amount, award_display, deadline, verified_source,
      source_domain, renewal_rule, description, criteria, required_docs, featured
    ) values (
      'a1000000-0000-4000-8000-000000000013'::uuid,
      'INSPIRE Scholarship for Higher Education (Previous Cycle)',
      'Department of Science & Technology (DST), Govt. of India',
      'Government of India',
      'All India',
      'DST INSPIRE Online Portal',
      'https://online-inspire.gov.in',
      'Manual portal application on online-inspire.gov.in (current cycle closed)',
      '["UG","PG"]'::jsonb,
      '["B.Sc","M.Sc"]'::jsonb,
      '["Basic & Natural Sciences"]'::jsonb,
      80000,
      '₹80,000 / year',
      '2026-11-25',
      true,
      'online-inspire.gov.in',
      'Minimum 7.0 CGPA or 60% annual marks in natural sciences.',
      'DST scholarship supporting top 1% Class 12 board students pursuing B.Sc/Integrated M.Sc in natural sciences. Shown to track closed/expired cycles accurately.',
      '[{"id":"c1","label":"Indian Nationality","field":"nationality","op":"eq","value":"Indian","weight":25,"required":true},{"id":"c2","label":"Natural Sciences Course (B.Sc / M.Sc)","field":"course","op":"in","value":["B.Sc","M.Sc"],"weight":45,"required":true},{"id":"c3","label":"Class 12 Marks >= 90%","field":"marks_12th","op":"gte","value":90,"weight":30,"required":true}]'::jsonb,
      '["12th Marksheet","Bonafide Certificate","Bank Passbook"]'::jsonb,
      false
    );
  end if;
end $$;
