begin;
create schema jobtrack_private;
revoke all on schema jobtrack_private from public, anon, authenticated;

-- A NULL scope is reserved for an authoritative shared source. Individual
-- copies never acquire shared access by supplying a matching posting_id.
create table jobtrack_private.extractions (
  id uuid primary key default gen_random_uuid(),
  scope_job_id uuid references public.jobs(id) on delete cascade,
  posting_id text not null,
  body_version bytea not null,
  mode text not null check (mode in ('sample','live')),
  skills jsonb not null check (jsonb_typeof(skills) = 'array'),
  unique nulls not distinct (scope_job_id, posting_id, body_version, mode)
);

-- Only an explicit request creates a row. Personal results stay here, never
-- in the reusable extraction. A worker crash releases its lease on timeout.
create table jobtrack_private.requests (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  shared boolean not null default false,
  mode text not null check (mode in ('sample','live')),
  extraction_id uuid references jobtrack_private.extractions(id) on delete set null,
  failed boolean not null default false,
  recommendation_status text not null default 'pending'
    check (recommendation_status in ('pending','ready','unconfigured','unsupported','empty','failed')),
  courses jsonb not null default '[]' check (jsonb_typeof(courses) = 'array'),
  queued_at timestamptz not null default now(),
  lease uuid unique,
  leased_until timestamptz
);
create index pending_analysis on jobtrack_private.requests (queued_at)
  where recommendation_status = 'pending' and not failed;

create function public.request_analysis(
  p_job_id uuid, p_updated_at timestamptz, p_mode text default 'sample'
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform from public.jobs j where j.id = p_job_id and j.user_id = auth.uid()
    and auth.jwt()->>'is_anonymous' = 'false' and j.updated_at = p_updated_at
    and j.text ~ '[^[:space:]]' for update;
  if not found then raise insufficient_privilege; end if;
  insert into jobtrack_private.requests as r (job_id, mode) values (p_job_id, p_mode)
    on conflict (job_id) do update set failed = false, recommendation_status = 'pending',
      mode = p_mode, courses = '[]', queued_at = now(), lease = null, leased_until = null,
      extraction_id = case when r.mode = p_mode then r.extraction_id end
      where r.mode <> p_mode or r.failed or r.recommendation_status = 'failed';
end $$;

create function public.read_analysis(p_job_id uuid, p_updated_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform from public.jobs j where j.id = p_job_id and j.user_id = auth.uid()
    and auth.jwt()->>'is_anonymous' = 'false' and j.updated_at = p_updated_at;
  if not found then raise insufficient_privilege; end if;
  return (
    select jsonb_build_object(
      'status', case when r.failed then 'failed' when e.id is null then 'pending' else 'ready' end,
      'mode', r.mode, 'skills', coalesce(e.skills, '[]'::jsonb),
      'recommendation_status', case when not r.failed then r.recommendation_status end,
      'courses', r.courses, 'owned_skills', p.owned_skills
    )
    from jobtrack_private.requests r
    left join jobtrack_private.extractions e on r.extraction_id = e.id
    left join public.profiles p on p.user_id = auth.uid()
    where r.job_id = p_job_id
  );
end $$;

revoke all on function public.request_analysis(uuid,timestamptz,text), public.read_analysis(uuid,timestamptz)
  from public, anon, authenticated;
grant execute on function public.request_analysis(uuid,timestamptz,text), public.read_analysis(uuid,timestamptz)
  to authenticated;

-- Invalidate leases too, so a late answer cannot replace a newer comparison.
create function jobtrack_private.job_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.text !~ '[^[:space:]]' then
    delete from jobtrack_private.requests where job_id = new.id;
    delete from jobtrack_private.extractions where scope_job_id = new.id;
  elsif new.text <> old.text or new.posting_id <> old.posting_id then
    update jobtrack_private.requests set shared = false, extraction_id = null,
      failed = false, recommendation_status = 'pending', courses = '[]',
      queued_at = now(), lease = null, leased_until = null where job_id = new.id;
    delete from jobtrack_private.extractions where scope_job_id = new.id;
  elsif new.role <> old.role then
    update jobtrack_private.requests set recommendation_status = 'pending',
      courses = '[]', queued_at = now(), lease = null, leased_until = null where job_id = new.id;
  end if;
  return null;
end $$;
create trigger analysis_job_changed after update of user_id, posting_id, text, role on public.jobs
  for each row execute function jobtrack_private.job_changed();

create function jobtrack_private.profile_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.owned_skills is not distinct from old.owned_skills then
    return null;
  end if;
  update jobtrack_private.requests r set recommendation_status = 'pending',
    courses = '[]', queued_at = now(), lease = null, leased_until = null
    from public.jobs j where j.id = r.job_id and j.user_id = coalesce(new.user_id, old.user_id);
  return null;
end $$;
create trigger analysis_profile_changed after insert or update or delete on public.profiles
  for each row execute function jobtrack_private.profile_changed();

-- The worker can only obtain consented work. It never reads memos, identities
-- or credentials, and gets no body on cache hits.
create function jobtrack_private.claim(p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  work jsonb;
begin
  if p_mode is null or p_mode not in ('sample','live') then raise invalid_parameter_value; end if;
  with next_request as (
    select job_id from jobtrack_private.requests
    where mode = p_mode and recommendation_status = 'pending' and not failed
      and (leased_until is null or leased_until < now())
    order by queued_at, job_id limit 1 for update skip locked
  ), claimed as (
    update jobtrack_private.requests r set lease = gen_random_uuid(),
      leased_until = now() + interval '20 minutes'
    from next_request n where r.job_id = n.job_id returning r.*
  )
  select jsonb_build_object(
    'lease', r.lease, 'posting_id', j.posting_id,
    'text', case when e.id is null then j.text end, 'skills', e.skills,
    'role', j.role, 'owned_skills', p.owned_skills
  ) into work
  from claimed r join public.jobs j on j.id = r.job_id
  left join public.profiles p on p.user_id = j.user_id
  left join jobtrack_private.extractions e on
    e.scope_job_id is not distinct from (case when not r.shared then j.id end)
    and e.posting_id = j.posting_id and e.mode = p_mode
    and e.body_version = sha256(convert_to(j.text, 'UTF8'));
  return work;
end $$;

create function jobtrack_private.finish(
  p_lease uuid, p_mode text, p_skills jsonb, p_status text, p_courses jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  task record;
  cached uuid;
begin
  select r.job_id, r.shared, j.posting_id, j.text into task
    from jobtrack_private.requests r join public.jobs j on j.id = r.job_id
    where r.lease = p_lease and r.mode = p_mode and r.leased_until > clock_timestamp()
    for update of r;
  if not found then return false; end if;
  if p_skills is not null then
    insert into jobtrack_private.extractions as e (scope_job_id, posting_id, body_version, mode, skills)
      values (case when not task.shared then task.job_id end, task.posting_id,
        sha256(convert_to(task.text, 'UTF8')), p_mode, p_skills)
      on conflict (scope_job_id, posting_id, body_version, mode) do update
        set skills = e.skills returning e.id into cached;
    -- A concurrent worker may have finished this shared input first.
    -- Recompute recommendations against the canonical result if they differ.
    if (select skills from jobtrack_private.extractions where id = cached) <> p_skills then
      p_status := 'pending';
      p_courses := '[]';
    end if;
  end if;
  update jobtrack_private.requests set extraction_id = cached, failed = cached is null,
    recommendation_status = p_status, courses = p_courses, lease = null, leased_until = null
    where job_id = task.job_id;
  return true;
end $$;

revoke all on all functions in schema jobtrack_private from public, anon, authenticated;
revoke all on all tables in schema jobtrack_private from public, anon, authenticated;
commit;
