-- ============================================================================
-- CampusConnect — Incremental Migration 002
-- Non-recursive profiles UPDATE policy, avatar ownership check,
-- least-privilege GRANT verification, Storage & Realtime alignment
-- ============================================================================
-- Run AFTER inspecting the live database with:
--   supabase/diagnostics/inspect_live_database.sql
--
-- Safety guarantees:
--   - Does NOT drop, recreate, or alter existing table columns.
--   - Does NOT delete or modify existing student records.
--   - Does NOT disable RLS on any table.
--   - Does NOT grant unrestricted access to anon.
--   - Safe and idempotent to run against the existing schema from 001.
-- ============================================================================

-- 1. Ensure Row Level Security stays enabled on all 5 application tables
alter table public.profiles enable row level security;
alter table public.notices enable row level security;
alter table public.study_partner_requests enable row level security;
alter table public.resources enable row level security;
alter table public.resource_favorites enable row level security;

-- 2. Ensure the profile privilege-escalation protection trigger function exists
--    and blocks authenticated/anon callers from assigning non-student roles on
--    INSERT or changing id, role, or created_at on UPDATE.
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

-- 3. Pre-flight safety check: abort if unexpected extra RLS policies exist on
--    the 5 CampusConnect tables or on storage.objects for our buckets, since
--    PostgreSQL combines permissive policies with OR logic.
do $$
declare
  v_extra_public text;
  v_extra_storage text;
begin
  select string_agg(format('%I.%I (%s)', tablename, policyname, cmd), ', ' order by tablename, policyname)
    into v_extra_public
  from pg_policies
  where schemaname = 'public'
    and (
      (tablename = 'profiles' and policyname not in ('profiles_select_own', 'profiles_insert_own', 'profiles_update_own'))
      or (tablename = 'notices' and policyname not in ('notices_select_authenticated', 'notices_insert_own', 'notices_delete_own'))
      or (tablename = 'study_partner_requests' and policyname not in ('partners_select_authenticated', 'partners_insert_own', 'partners_delete_own'))
      or (tablename = 'resources' and policyname not in ('resources_select_authenticated', 'resources_insert_own', 'resources_delete_own'))
      or (tablename = 'resource_favorites' and policyname not in ('favorites_select_own', 'favorites_insert_own', 'favorites_delete_own'))
    );

  if v_extra_public is not null then
    raise exception 'Unexpected RLS policies found on public tables: %. Inspect and remove/reconcile them before re-running this migration.', v_extra_public;
  end if;

  select string_agg(format('%s (%s)', policyname, cmd), ', ' order by policyname)
    into v_extra_storage
  from pg_policies
  where schemaname = 'storage'
    and tablename = 'objects'
    and policyname not in (
      'academic_resources_select_auth',
      'academic_resources_insert_own',
      'academic_resources_delete_own',
      'profile_avatars_select_own',
      'profile_avatars_insert_own',
      'profile_avatars_delete_own'
    )
    and (
      coalesce(qual, '') ilike '%academic-resources%'
      or coalesce(with_check, '') ilike '%academic-resources%'
      or coalesce(qual, '') ilike '%profile-avatars%'
      or coalesce(with_check, '') ilike '%profile-avatars%'
      or (qual is null and with_check is null)
      or btrim(coalesce(qual, '')) = 'true'
      or btrim(coalesce(with_check, '')) = 'true'
    );

  if v_extra_storage is not null then
    raise exception 'Unexpected broad or bucket-matching policies found on storage.objects: %. Inspect and remove/reconcile them before re-running this migration.', v_extra_storage;
  end if;
end;
$$;

-- 4. Re-assert profiles_insert_own restricting inserts to the owning user with
--    the default student role, and replace the recursive profiles_update_own
--    policy with a simple, non-recursive owner-only UPDATE policy that also
--    enforces avatar_path stays empty or inside the owner's Storage folder.
--    Role escalation is prevented independently by:
--      (a) omitting `role` from BOTH INSERT and UPDATE column-level GRANTs,
--      (b) profiles_insert_own requiring role = 'student', and
--      (c) BEFORE INSERT OR UPDATE trigger trg_profiles_protect_fields.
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
    and (
      avatar_path = ''
      or avatar_path like auth.uid()::text || '/%'
    )
  );

-- 5. Clean up ALL table-level AND residual column-level GRANTs, then re-assert
--    least-privilege PostgreSQL GRANTs.
--    Note: REVOKE ALL ON TABLE alone does NOT clear column-level ACLs stored
--    in pg_attribute.attacl, so we explicitly revoke them for every column that
--    has a non-null attacl before granting the intended columns.
--    `role` is intentionally excluded from BOTH INSERT and UPDATE grants so the
--    database default ('student') / handle_new_user() trigger assigns it.
--    No sequences exist (all primary keys use UUIDs).
--    No UPDATE grant on notices, study_partner_requests, resources, or resource_favorites.
--    No DELETE grant on profiles.
revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.notices from public, anon, authenticated;
revoke all on table public.study_partner_requests from public, anon, authenticated;
revoke all on table public.resources from public, anon, authenticated;
revoke all on table public.resource_favorites from public, anon, authenticated;

do $$
declare
  r record;
begin
  for r in
    select n.nspname as schema_name, c.relname as table_name, a.attname as column_name
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in (
        'profiles',
        'notices',
        'study_partner_requests',
        'resources',
        'resource_favorites'
      )
      and a.attnum > 0
      and not a.attisdropped
      and a.attacl is not null
  loop
    execute format(
      'revoke all (%I) on table %I.%I from public, anon, authenticated',
      r.column_name,
      r.schema_name,
      r.table_name
    );
  end loop;
end;
$$;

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

-- 6. Keep direct API execution revoked on SECURITY DEFINER trigger functions
do $$
begin
  if to_regprocedure('public.handle_new_user()') is not null then
    revoke execute on function public.handle_new_user() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.enforce_notice_author_name()') is not null then
    revoke execute on function public.enforce_notice_author_name() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.enforce_partner_author_name()') is not null then
    revoke execute on function public.enforce_partner_author_name() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.sync_author_display_name()') is not null then
    revoke execute on function public.sync_author_display_name() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.handle_user_email_updated()') is not null then
    revoke execute on function public.handle_user_email_updated() from public, anon, authenticated;
  end if;
end;
$$;

-- 7. Safely ensure private Storage buckets exist with exact size limits & MIME allowlists
--    Uses ON CONFLICT (id) DO UPDATE so existing buckets/files are preserved without duplicates.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'academic-resources',
  'academic-resources',
  false,
  26214400, -- 25 MB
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
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-avatars',
  'profile-avatars',
  false,
  5242880, -- 5 MB
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 8. Safely ensure owner-folder Storage policies exist without duplicating policies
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

-- 9. Ensure Supabase Realtime publication includes notices, study_partner_requests, resources
--    (profiles and resource_favorites are intentionally excluded).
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

-- 10. Reload PostgREST schema & privilege cache
notify pgrst, 'reload schema';
