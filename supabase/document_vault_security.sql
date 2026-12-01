-- ScholarFind AI — Document Vault Security Migration (Idempotent)
-- Purpose:
--   1. Create/enforce a PRIVATE Supabase Storage bucket (`student-documents`) with 5 MB & MIME restrictions.
--   2. Enforce strict owner-only `storage.objects` RLS policies scoped to `auth.uid()` and path `user_id/document_uuid/filename`.
--   3. Harden `public.documents` with `storage_path`, RLS, strict constraints, and ownership/path-immutability triggers.
-- Safety:
--   - Does NOT drop tables, truncate tables, change UUID column types, or delete existing user/scholarship records.
--   - Review and run manually in Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

grant usage on schema public to anon, authenticated;

-- 1. PRIVATE STORAGE BUCKET (Never public)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-documents',
  'student-documents',
  false,
  5242880, -- 5 MB hard server limit
  array['application/pdf', 'image/jpeg', 'image/png']::text[]
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png']::text[];


-- 2. STRICT SUPABASE STORAGE OBJECT RLS POLICIES (`storage.objects`)
-- Note: `storage.objects` already has RLS enabled on hosted Supabase.
-- Path contract enforced: `<user_id>/<document_uuid>/<sanitized_filename>`
drop policy if exists "Vault owners can view own documents" on storage.objects;
create policy "Vault owners can view own documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'student-documents'
    and (select auth.uid()) is not null
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and array_length(storage.foldername(name), 1) = 2
    and name !~ '(\.\.|\\)'
    and (owner is null or owner = (select auth.uid()))
  );

drop policy if exists "Vault owners can upload own documents" on storage.objects;
create policy "Vault owners can upload own documents"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'student-documents'
    and (select auth.uid()) is not null
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and name !~ '(\.\.|\\)'
    and name ~* ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]+\.(pdf|jpg|jpeg|png)$')
    and lower(storage.extension(name)) in ('pdf', 'jpg', 'jpeg', 'png')
    and (owner is null or owner = (select auth.uid()))
  );

drop policy if exists "Vault owners can update own documents" on storage.objects;
create policy "Vault owners can update own documents"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'student-documents'
    and (select auth.uid()) is not null
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and array_length(storage.foldername(name), 1) = 2
    and name !~ '(\.\.|\\)'
    and (owner is null or owner = (select auth.uid()))
  )
  with check (
    bucket_id = 'student-documents'
    and (select auth.uid()) is not null
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and name !~ '(\.\.|\\)'
    and name ~* ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]+\.(pdf|jpg|jpeg|png)$')
    and lower(storage.extension(name)) in ('pdf', 'jpg', 'jpeg', 'png')
    and (owner is null or owner = (select auth.uid()))
  );

drop policy if exists "Vault owners can delete own documents" on storage.objects;
create policy "Vault owners can delete own documents"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'student-documents'
    and (select auth.uid()) is not null
    and (select auth.uid())::text = (storage.foldername(name))[1]
    and array_length(storage.foldername(name), 1) = 2
    and name !~ '(\.\.|\\)'
    and (owner is null or owner = (select auth.uid()))
  );


-- 3. HARDEN `public.documents` METADATA TABLE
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
alter table public.documents add column if not exists notes text not null default '';
alter table public.documents add column if not exists expiry_date text not null default '';
alter table public.documents add column if not exists content_preview text not null default '';
alter table public.documents add column if not exists verification_state text not null default 'Pending Review';
alter table public.documents alter column id set default gen_random_uuid();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.documents'::regclass
      and conname = 'documents_file_size_check'
  ) then
    alter table public.documents
      add constraint documents_file_size_check
      check (file_size >= 0 and file_size <= 5242880) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.documents'::regclass
      and conname = 'documents_verification_state_check'
  ) then
    alter table public.documents
      add constraint documents_verification_state_check
      check (verification_state in ('Verified', 'Pending Review', 'Needs Update')) not valid;
  end if;
end $$;

create index if not exists idx_documents_user_id on public.documents (user_id);

-- Enforce strict path ownership, MIME/size bounds, and immutable ownership/storage_path on UPDATE
create or replace function public.enforce_document_security()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  expected_prefix text;
begin
  if tg_op = 'INSERT' then
    expected_prefix := new.user_id::text || '/';
    if coalesce(new.storage_path, '') = '' or left(new.storage_path, length(expected_prefix)) <> expected_prefix then
      raise exception 'Invalid storage_path owner prefix.';
    end if;
    if position('..' in new.storage_path) > 0 or position('\' in new.storage_path) > 0 then
      raise exception 'Unsafe path traversal characters in storage_path.';
    end if;
    if new.storage_path !~* ('^' || new.user_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]+\.(pdf|jpg|jpeg|png)$') then
      raise exception 'storage_path must match user_id/document_uuid/filename.';
    end if;
    if new.mime_type not in ('application/pdf', 'image/jpeg', 'image/png') then
      raise exception 'Unsupported document MIME type.';
    end if;
    if new.file_size <= 0 or new.file_size > 5242880 then
      raise exception 'Document size must be between 1 byte and 5 MB.';
    end if;
  elsif tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then
      raise exception 'Cannot modify document owner (user_id).';
    end if;
    if new.storage_path is distinct from old.storage_path then
      raise exception 'Cannot reassign document storage_path.';
    end if;
  end if;

  if new.verification_state not in ('Verified', 'Pending Review', 'Needs Update') then
    raise exception 'Invalid verification_state value.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_document_security on public.documents;
create trigger trg_enforce_document_security
  before insert or update on public.documents
  for each row execute function public.enforce_document_security();

alter table public.documents enable row level security;
revoke all on public.documents from anon;
grant select, insert, update, delete on public.documents to authenticated;

drop policy if exists "Users can view own documents" on public.documents;
create policy "Users can view own documents"
  on public.documents for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own documents" on public.documents;
create policy "Users can insert own documents"
  on public.documents for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own documents" on public.documents;
create policy "Users can update own documents"
  on public.documents for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own documents" on public.documents;
create policy "Users can delete own documents"
  on public.documents for delete
  to authenticated
  using ((select auth.uid()) = user_id);
