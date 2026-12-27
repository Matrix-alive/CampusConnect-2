-- ============================================================================
-- CampusConnect — Complete Supabase Setup (Schema + RLS + GRANTs + Storage)
-- ============================================================================
-- Run this ENTIRE script once in:
--   Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- Includes:
--   1. Tables: profiles, notices, study_partner_requests, resources,
--      resource_favorites
--   2. Constraints, foreign keys, indexes, and updated_at triggers
--   3. Safe auto-profile trigger on signup + email sync + author name sync
--   4. Privilege-escalation protection trigger on profiles
--   5. Row Level Security (RLS) policies on all 5 tables
--   6. Explicit least-privilege PostgreSQL GRANTs for `authenticated`
--      (`anon` explicitly revoked on all 5 tables)
--   7. Private Storage buckets: academic-resources (25 MB), profile-avatars (5 MB)
--      with owner-folder policies
--   8. Supabase Realtime publication for live updates
--   9. PostgREST schema reload + verification snapshot
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Shared updated_at trigger function
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Application Tables

-- 2.1 Profiles (extends auth.users; strictly private to owning student)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  email text not null,
  branch_year text not null default '' check (char_length(branch_year) <= 100),
  student_id text not null default '' check (char_length(student_id) <= 64),
  avatar_path text not null default '',
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_profiles_student_id_unique
  on public.profiles (lower(student_id))
  where student_id <> '';

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.role is distinct from 'student' then
        raise exception 'New profiles must have the default student role.';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.id <> old.id then
        raise exception 'Profile ID cannot be modified.';
      end if;
      if new.role <> old.role then
        raise exception 'Role cannot be changed by the user.';
      end if;
      if new.created_at <> old.created_at then
        raise exception 'Creation timestamp cannot be modified.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_fields on public.profiles;
create trigger trg_profiles_protect_fields
  before insert or update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- 2.2 Notices
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name text not null check (char_length(trim(author_name)) between 1 and 120),
  title text not null check (char_length(trim(title)) between 1 and 200),
  category text not null default 'General'
    check (category in ('Exam', 'Deadline', 'Event', 'Lab', 'General')),
  due_date date,
  description text not null check (char_length(trim(description)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notices_created_at on public.notices (created_at desc);
create index if not exists idx_notices_category on public.notices (category);
create index if not exists idx_notices_user_id on public.notices (user_id);

drop trigger if exists trg_notices_updated_at on public.notices;
create trigger trg_notices_updated_at
  before update on public.notices
  for each row execute function public.handle_updated_at();

-- 2.3 Study Partner Requests
create table if not exists public.study_partner_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  subject text not null check (char_length(trim(subject)) between 1 and 120),
  topic text not null check (char_length(trim(topic)) between 1 and 240),
  mode text not null default 'Online'
    check (mode in ('Online', 'Library', 'Campus', 'Group')),
  time_slot text not null check (char_length(trim(time_slot)) between 1 and 120),
  contact text not null check (char_length(trim(contact)) between 1 and 180),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_partners_created_at
  on public.study_partner_requests (created_at desc);
create index if not exists idx_partners_subject
  on public.study_partner_requests (subject);
create index if not exists idx_partners_user_id
  on public.study_partner_requests (user_id);

drop trigger if exists trg_partners_updated_at on public.study_partner_requests;
create trigger trg_partners_updated_at
  before update on public.study_partner_requests
  for each row execute function public.handle_updated_at();

-- 2.4 Academic Resources (metadata + private Storage path)
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name text not null check (char_length(trim(author_name)) between 1 and 120),
  title text not null check (char_length(trim(title)) between 1 and 200),
  subject text not null check (char_length(trim(subject)) between 1 and 120),
  type text not null default 'Link'
    check (type in ('PDF', 'Notes', 'Video', 'Link', 'Code')),
  source_type text not null default 'link'
    check (source_type in ('link', 'file')),
  url text not null default '',
  storage_bucket text not null default '',
  storage_path text not null default '',
  file_name text not null default '' check (char_length(file_name) <= 240),
  file_mime_type text not null default '' check (char_length(file_mime_type) <= 120),
  file_size bigint not null default 0 check (file_size >= 0 and file_size <= 26214400),
  description text not null default '' check (char_length(description) <= 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resources_source_integrity check (
    (source_type = 'link' and url ~ '^https?://')
    or (source_type = 'file' and storage_bucket <> '' and storage_path <> '')
  )
);

create index if not exists idx_resources_created_at on public.resources (created_at desc);
create index if not exists idx_resources_subject on public.resources (subject);
create index if not exists idx_resources_type on public.resources (type);
create index if not exists idx_resources_user_id on public.resources (user_id);

drop trigger if exists trg_resources_updated_at on public.resources;
create trigger trg_resources_updated_at
  before update on public.resources
  for each row execute function public.handle_updated_at();

-- 2.5 Per-User Resource Favourites
create table if not exists public.resource_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  resource_id uuid not null references public.resources (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, resource_id)
);

create index if not exists idx_favorites_user_id on public.resource_favorites (user_id);
create index if not exists idx_favorites_resource_id on public.resource_favorites (resource_id);

-- 3. Auth & Integrity Triggers

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_branch_year text;
  v_student_id text;
begin
  v_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Student'
  );
  v_branch_year := coalesce(trim(new.raw_user_meta_data ->> 'branch_year'), '');
  v_student_id := coalesce(trim(new.raw_user_meta_data ->> 'student_id'), '');

  begin
    insert into public.profiles (id, full_name, email, branch_year, student_id, role)
    values (new.id, v_full_name, coalesce(new.email, ''), v_branch_year, v_student_id, 'student')
    on conflict (id) do nothing;
  exception when unique_violation then
    insert into public.profiles (id, full_name, email, branch_year, student_id, role)
    values (new.id, v_full_name, coalesce(new.email, ''), v_branch_year, '', 'student')
    on conflict (id) do nothing;
  end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.enforce_notice_author_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  select p.full_name into v_name from public.profiles p where p.id = new.user_id;
  if v_name is not null and trim(v_name) <> '' then
    new.author_name := v_name;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notices_enforce_author on public.notices;
create trigger trg_notices_enforce_author
  before insert or update on public.notices
  for each row execute function public.enforce_notice_author_name();

drop trigger if exists trg_resources_enforce_author on public.resources;
create trigger trg_resources_enforce_author
  before insert or update on public.resources
  for each row execute function public.enforce_notice_author_name();

create or replace function public.enforce_partner_author_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  select p.full_name into v_name from public.profiles p where p.id = new.user_id;
  if v_name is not null and trim(v_name) <> '' then
    new.name := v_name;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_partners_enforce_author on public.study_partner_requests;
create trigger trg_partners_enforce_author
  before insert or update on public.study_partner_requests
  for each row execute function public.enforce_partner_author_name();

create or replace function public.sync_author_display_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.full_name is distinct from old.full_name then
    update public.notices set author_name = new.full_name where user_id = new.id;
    update public.study_partner_requests set name = new.full_name where user_id = new.id;
    update public.resources set author_name = new.full_name where user_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_sync_author_name on public.profiles;
create trigger trg_profiles_sync_author_name
  after update of full_name on public.profiles
  for each row execute function public.sync_author_display_name();

create or replace function public.handle_user_email_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles
      set email = coalesce(new.email, email)
      where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.handle_user_email_updated();

-- Revoke direct API execution of trigger functions
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.enforce_notice_author_name() from public, anon, authenticated;
revoke execute on function public.enforce_partner_author_name() from public, anon, authenticated;
revoke execute on function public.sync_author_display_name() from public, anon, authenticated;
revoke execute on function public.handle_user_email_updated() from public, anon, authenticated;

-- 4. Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.notices enable row level security;
alter table public.study_partner_requests enable row level security;
alter table public.resources enable row level security;
alter table public.resource_favorites enable row level security;

-- Profiles: strictly private to owning student
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id and role = 'student');

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

-- Notices: readable by authenticated students; owner-only writes/deletes
drop policy if exists "notices_select_authenticated" on public.notices;
create policy "notices_select_authenticated"
  on public.notices for select
  to authenticated
  using (true);

drop policy if exists "notices_insert_own" on public.notices;
create policy "notices_insert_own"
  on public.notices for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "notices_delete_own" on public.notices;
create policy "notices_delete_own"
  on public.notices for delete
  to authenticated
  using (auth.uid() = user_id);

-- Study Partner Requests: readable by authenticated; owner-only writes/deletes
drop policy if exists "partners_select_authenticated" on public.study_partner_requests;
create policy "partners_select_authenticated"
  on public.study_partner_requests for select
  to authenticated
  using (true);

drop policy if exists "partners_insert_own" on public.study_partner_requests;
create policy "partners_insert_own"
  on public.study_partner_requests for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "partners_delete_own" on public.study_partner_requests;
create policy "partners_delete_own"
  on public.study_partner_requests for delete
  to authenticated
  using (auth.uid() = user_id);

-- Resources: readable by authenticated; owner-only writes/deletes
drop policy if exists "resources_select_authenticated" on public.resources;
create policy "resources_select_authenticated"
  on public.resources for select
  to authenticated
  using (true);

drop policy if exists "resources_insert_own" on public.resources;
create policy "resources_insert_own"
  on public.resources for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      source_type = 'link'
      or (storage_bucket = 'academic-resources' and storage_path like auth.uid()::text || '/%')
    )
  );

drop policy if exists "resources_delete_own" on public.resources;
create policy "resources_delete_own"
  on public.resources for delete
  to authenticated
  using (auth.uid() = user_id);

-- Resource Favourites: strictly private per user
drop policy if exists "favorites_select_own" on public.resource_favorites;
create policy "favorites_select_own"
  on public.resource_favorites for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "favorites_insert_own" on public.resource_favorites;
create policy "favorites_insert_own"
  on public.resource_favorites for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "favorites_delete_own" on public.resource_favorites;
create policy "favorites_delete_own"
  on public.resource_favorites for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. Explicit Least-Privilege PostgreSQL GRANTs (Required alongside RLS)
revoke all on table public.profiles from anon, authenticated;
revoke all on table public.notices from anon, authenticated;
revoke all on table public.study_partner_requests from anon, authenticated;
revoke all on table public.resources from anon, authenticated;
revoke all on table public.resource_favorites from anon, authenticated;

grant usage on schema public to authenticated;

grant select on table public.profiles to authenticated;
grant insert (id, full_name, email, branch_year, student_id)
  on table public.profiles to authenticated;
grant update (full_name, branch_year, student_id, avatar_path)
  on table public.profiles to authenticated;

grant select, insert, delete on table public.notices to authenticated;
grant select, insert, delete on table public.study_partner_requests to authenticated;
grant select, insert, delete on table public.resources to authenticated;
grant select, insert, delete on table public.resource_favorites to authenticated;

-- 6. Private Storage Buckets & Owner-Folder Policies
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'academic-resources',
  'academic-resources',
  false,
  26214400,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/rtf',
    'application/zip',
    'application/x-zip',
    'application/x-zip-compressed',
    'application/json',
    'application/xml',
    'application/javascript',
    'application/x-python-code',
    'application/x-yaml',
    'text/plain',
    'text/markdown',
    'text/csv',
    'text/html',
    'text/css',
    'text/xml',
    'text/javascript',
    'text/x-python',
    'text/x-c',
    'text/x-c++src',
    'text/x-java-source',
    'text/x-typescript',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'application/octet-stream'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-avatars',
  'profile-avatars',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "academic_resources_select_auth" on storage.objects;
create policy "academic_resources_select_auth"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'academic-resources');

drop policy if exists "academic_resources_insert_own" on storage.objects;
create policy "academic_resources_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'academic-resources'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "academic_resources_delete_own" on storage.objects;
create policy "academic_resources_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'academic-resources'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "profile_avatars_select_own" on storage.objects;
create policy "profile_avatars_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'profile-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "profile_avatars_insert_own" on storage.objects;
create policy "profile_avatars_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'profile-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "profile_avatars_delete_own" on storage.objects;
create policy "profile_avatars_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'profile-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 7. Backfill any existing auth.users rows missing a public.profiles row
insert into public.profiles (id, full_name, email, branch_year, student_id, role)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Student'
  ),
  coalesce(u.email, ''),
  coalesce(trim(u.raw_user_meta_data ->> 'branch_year'), ''),
  case
    when nullif(trim(u.raw_user_meta_data ->> 'student_id'), '') is not null
     and not exists (
       select 1
       from public.profiles existing_p
       where lower(existing_p.student_id) = lower(trim(u.raw_user_meta_data ->> 'student_id'))
     )
    then trim(u.raw_user_meta_data ->> 'student_id')
    else ''
  end,
  'student'
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- 8. Supabase Realtime Publication
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notices;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.study_partner_requests;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.resources;
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;

-- 9. Reload PostgREST schema & privilege cache + verify RLS status
notify pgrst, 'reload schema';

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
order by c.relname;
