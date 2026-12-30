begin;

-- The inference provider determines cache identity. Network routes do not.
alter table jobtrack_private.extractions
  drop constraint extractions_mode_check,
  add constraint extractions_mode_check check (mode in ('sample', 'live', 'local'));
alter table jobtrack_private.requests
  drop constraint requests_mode_check,
  add constraint requests_mode_check check (mode in ('sample', 'live', 'local'));

-- Administrators explicitly opt in individual accounts. Clients can only
-- check their own eligibility, never enumerate or modify this list.
create table jobtrack_private.local_analysis_users (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table jobtrack_private.local_analysis_users enable row level security;
revoke all on jobtrack_private.local_analysis_users from public, anon, authenticated;

create function public.can_use_local_analysis() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from jobtrack_private.local_analysis_users
    where user_id = auth.uid() and auth.jwt()->>'is_anonymous' = 'false'
  )
$$;
revoke all on function public.can_use_local_analysis() from public, anon, authenticated;
-- Supabase may grant new public functions to service_role by default.
do $$
begin
  if to_regrole('service_role') is not null then
    revoke all on function public.can_use_local_analysis() from service_role;
  end if;
end $$;
grant execute on function public.can_use_local_analysis() to authenticated;

create or replace function public.request_analysis(
  p_job_id uuid, p_updated_at timestamptz, p_mode text default 'sample'
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_mode = 'local' and not public.can_use_local_analysis() then
    raise insufficient_privilege;
  end if;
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

-- Preserve existing owner and worker grants when upgrading a running queue.
create or replace function jobtrack_private.claim(p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  work jsonb;
begin
  if p_mode is null or p_mode not in ('sample', 'live', 'local') then
    raise invalid_parameter_value;
  end if;
  with next_request as (
    select job_id from jobtrack_private.requests q
    where mode = p_mode and recommendation_status = 'pending' and not failed
      and (leased_until is null or leased_until < now())
      -- Access may have been revoked since the request was queued.
      and (p_mode <> 'local' or exists (
        select from public.jobs j
        join jobtrack_private.local_analysis_users u on u.user_id = j.user_id
        where j.id = q.job_id
      ))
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

commit;
