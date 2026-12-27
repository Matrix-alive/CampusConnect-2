-- ============================================================================
-- CampusConnect — Read-Only Live Database Diagnostic Script
-- ============================================================================
-- Safe to execute anytime in:
--   Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- Strictly READ-ONLY: contains ONLY SELECT statements.
-- Does NOT run INSERT, UPDATE, DELETE, DROP, TRUNCATE, or ALTER.
-- ============================================================================

-- 1. Check table existence and RLS status for all 5 CampusConnect tables
select
  expected.table_name,
  (c.oid is not null) as table_exists,
  coalesce(c.relrowsecurity, false) as rls_enabled,
  coalesce(c.relforcerowsecurity, false) as rls_forced
from (
  values
    ('profiles'),
    ('notices'),
    ('study_partner_requests'),
    ('resources'),
    ('resource_favorites')
) as expected(table_name)
left join pg_namespace n on n.nspname = 'public'
left join pg_class c on c.relnamespace = n.oid and c.relname = expected.table_name and c.relkind = 'r'
order by expected.table_name;

-- 2. Inspect actual columns, data types, nullability, and defaults
select
  table_name,
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
order by table_name, ordinal_position;

-- 3. Inspect primary keys, foreign keys, unique, and check constraints
select
  tc.table_name,
  tc.constraint_name,
  tc.constraint_type,
  pg_get_constraintdef(con.oid) as constraint_definition
from information_schema.table_constraints tc
join pg_namespace n on n.nspname = tc.table_schema
join pg_class cl on cl.relnamespace = n.oid and cl.relname = tc.table_name
join pg_constraint con on con.conrelid = cl.oid and con.conname = tc.constraint_name
where tc.table_schema = 'public'
  and tc.table_name in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
order by tc.table_name, tc.constraint_type, tc.constraint_name;

-- 4. Inspect indexes on all 5 tables
select
  tablename as table_name,
  indexname as index_name,
  indexdef as index_definition
from pg_indexes
where schemaname = 'public'
  and tablename in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
order by tablename, indexname;

-- 5. Inspect schema-level USAGE privilege for anon and authenticated
select
  'public' as schema_name,
  r.rolname as role_name,
  has_schema_privilege(r.rolname, 'public', 'USAGE') as has_usage,
  has_schema_privilege(r.rolname, 'public', 'CREATE') as has_create
from pg_roles r
where r.rolname in ('anon', 'authenticated')
order by r.rolname;

-- 6. Inspect table-level GRANT privileges for anon and authenticated
select
  table_name,
  grantee,
  string_agg(privilege_type, ', ' order by privilege_type) as table_privileges
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
  and table_name in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
group by table_name, grantee
order by table_name, grantee;

-- 7. Inspect ALL explicit column-level ACLs across all 5 tables (pg_attribute.attacl)
--    REVOKE ALL ON TABLE does NOT clear these; check for unexpected role/column grants.
select
  c.relname as table_name,
  a.attname as column_name,
  a.attacl::text as column_acl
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
order by c.relname, a.attname;

-- 7b. Effective column-level grants from information_schema (all 5 tables)
select
  table_name,
  grantee,
  column_name,
  string_agg(privilege_type, ', ' order by privilege_type) as column_privileges
from information_schema.role_column_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
  and table_name in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
group by table_name, grantee, column_name
order by table_name, grantee, column_name;

-- 8. Inspect ALL RLS policies on the 5 public application tables
select
  schemaname,
  tablename as table_name,
  policyname as policy_name,
  permissive,
  roles,
  cmd,
  qual as using_expression,
  with_check as with_check_expression
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
order by tablename, cmd, policyname;

-- 8b. Flag multiple permissive policies on the same table/command (OR-bypass risk)
--     and any unexpected policy names outside the expected CampusConnect set
select
  tablename as table_name,
  cmd,
  count(*) as policy_count,
  string_agg(policyname, ', ' order by policyname) as policy_names
from pg_policies
where schemaname = 'public'
  and permissive = 'PERMISSIVE'
  and tablename in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
group by tablename, cmd
having count(*) > 1
order by tablename, cmd;

-- 8c. Specifically verify profiles INSERT and UPDATE policy definitions
select
  policyname as policy_name,
  permissive,
  roles,
  cmd,
  qual as using_expression,
  with_check as with_check_expression
from pg_policies
where schemaname = 'public'
  and tablename = 'profiles'
  and cmd in ('INSERT', 'UPDATE')
order by cmd, policyname;

-- 9. Inspect triggers on public tables and auth.users
select
  n.nspname as table_schema,
  c.relname as table_name,
  t.tgname as trigger_name,
  t.tgenabled as enabled_state,
  pg_get_triggerdef(t.oid) as trigger_definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal
  and (
    (n.nspname = 'public' and c.relname in (
      'profiles',
      'notices',
      'study_partner_requests',
      'resources',
      'resource_favorites'
    ))
    or (n.nspname = 'auth' and c.relname = 'users')
  )
order by n.nspname, c.relname, t.tgname;

-- 10. Inspect CampusConnect database functions (security definer, search_path, API execute rights)
select
  p.proname as function_name,
  p.prosecdef as security_definer,
  p.proconfig as function_config,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'handle_updated_at',
    'prevent_profile_privilege_escalation',
    'handle_new_user',
    'enforce_notice_author_name',
    'enforce_partner_author_name',
    'sync_author_display_name',
    'handle_user_email_updated'
  )
order by p.proname;

-- 11. Check for auth.users missing a matching public.profiles row (count only, no PII)
select
  count(*) as auth_users_total,
  count(*) filter (where p.id is null) as auth_users_missing_profile
from auth.users u
left join public.profiles p on p.id = u.id;

-- 12. Inspect Supabase Realtime publication membership
select
  pubname as publication_name,
  schemaname,
  tablename as table_name
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename in (
    'profiles',
    'notices',
    'study_partner_requests',
    'resources',
    'resource_favorites'
  )
order by tablename;

-- 13. Inspect Storage buckets configuration vs CampusConnect requirements
--     Expected: academic-resources (public=false, 26214400 bytes / 25 MB)
--               profile-avatars    (public=false, 5242880 bytes  / 5 MB)
select
  expected.bucket_id,
  (b.id is not null) as bucket_exists,
  b.public as is_public,
  (coalesce(b.public, true) = false) as privacy_matches,
  b.file_size_limit,
  expected.expected_limit_bytes,
  (b.file_size_limit = expected.expected_limit_bytes) as size_limit_matches,
  b.allowed_mime_types,
  b.created_at,
  b.updated_at
from (
  values
    ('academic-resources', 26214400::bigint),
    ('profile-avatars', 5242880::bigint)
) as expected(bucket_id, expected_limit_bytes)
left join storage.buckets b on b.id = expected.bucket_id
order by expected.bucket_id;

-- 14. Inspect ALL Storage RLS policies on storage.objects
--     Review for any broader policies (e.g. USING (true) or extra policies on our buckets).
select
  policyname as policy_name,
  permissive,
  roles,
  cmd,
  qual as using_expression,
  with_check as with_check_expression
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
order by cmd, policyname;

-- 14b. Flag unexpected storage.objects policies outside the 6 expected CampusConnect names
select
  policyname as unexpected_policy_name,
  permissive,
  roles,
  cmd,
  qual as using_expression,
  with_check as with_check_expression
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
order by cmd, policyname;
