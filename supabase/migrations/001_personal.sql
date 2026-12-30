begin;

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  posting_id text not null check (posting_id ~ '[^[:space:]]'),
  company text not null check (company ~ '[^[:space:]]'),
  title text not null check (title ~ '[^[:space:]]'),
  industry text,
  role text not null check (role ~ '[^[:space:]]'),
  career text,
  region text,
  posted_at date,
  text text not null default '',
  url text check (url ~* '^https?://[^[:space:]]+$'),
  deadline date,
  is_starred boolean not null default false,
  skills text[] not null default '{}',
  stage text not null default '관심'
    check (stage in ('관심', '지원 완료', '서류 통과', '면접', '최종 합격', '불합격', '지원 철회')),
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, posting_id)
);

create table public.interests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text,
  field text,
  active boolean not null default true,
  enabled_at timestamptz not null default now(),
  check (coalesce(role, '') ~ '[^[:space:]]' or coalesce(field, '') ~ '[^[:space:]]')
);

create index interests_owner on public.interests (user_id, enabled_at desc);

create function public.touch_job() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger touch_job before update on public.jobs
  for each row execute function public.touch_job();

create function public.touch_interest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.active and (not old.active or new.role is distinct from old.role
    or new.field is distinct from old.field) then
    new.enabled_at := now();
  else
    new.enabled_at := old.enabled_at;
  end if;
  return new;
end $$;

create trigger touch_interest before update on public.interests
  for each row execute function public.touch_interest();

alter table public.jobs enable row level security;
alter table public.interests enable row level security;

revoke all on public.jobs, public.interests from public, anon, authenticated;
grant select, insert, update, delete on public.jobs, public.interests to authenticated;

-- FOR ALL uses the same owner check on both existing and proposed rows.
create policy own_jobs on public.jobs for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false')
  with check (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false');

create policy own_interests on public.interests for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false')
  with check (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false');

commit;
