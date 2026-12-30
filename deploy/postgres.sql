-- Plain PostgreSQL 15+ ONLY. Run once on a new database as its administrator.
-- This identity boundary does not store passwords or validate browser tokens.
-- A trusted API verifies the login and sets transaction-local claims before
-- assuming the authenticated role. Never grant these roles to end users.
begin;
create role anon nologin;
create role authenticated nologin;
create schema auth;
revoke all on schema auth from public;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable set search_path = '' as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb
$$;
create function auth.uid() returns uuid language sql stable set search_path = '' as $$
  select (auth.jwt()->>'sub')::uuid
$$;
revoke all on function auth.jwt(), auth.uid() from public;
grant usage on schema auth to authenticated;
grant execute on function auth.jwt(), auth.uid() to authenticated;
commit;
