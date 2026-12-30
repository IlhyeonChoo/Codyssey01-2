begin;

-- Version only personal recommendations. Existing extractions remain reusable.
alter table jobtrack_private.requests
  add column recommendation_version integer not null default 0,
  add column canonical_owned_skills jsonb
    check (jsonb_typeof(canonical_owned_skills) = 'array');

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
      where r.mode <> p_mode or r.failed or r.recommendation_status = 'failed'
        or (r.extraction_id is not null and r.recommendation_status <> 'pending'
            and r.recommendation_version < 1);
end $$;

create or replace function public.read_analysis(p_job_id uuid, p_updated_at timestamptz) returns jsonb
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
      'recommendations_stale', r.recommendation_version < 1 and e.id is not null
        and not r.failed and r.recommendation_status not in ('pending', 'failed'),
      -- A profile edit invalidates the comparison before the next worker runs.
      'canonical_owned_skills', case when r.recommendation_status <> 'pending'
        and not r.failed and r.recommendation_version >= 1 then r.canonical_owned_skills end,
      'courses', r.courses, 'owned_skills', p.owned_skills
    )
    from jobtrack_private.requests r
    left join jobtrack_private.extractions e on r.extraction_id = e.id
    left join public.profiles p on p.user_id = auth.uid()
    where r.job_id = p_job_id
  );
end $$;

create or replace function jobtrack_private.finish(
  p_lease uuid, p_mode text, p_skills jsonb, p_status text, p_courses jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  task record;
  cached uuid;
  version integer := 0;
  canonical jsonb;
begin
  select r.job_id, r.shared, j.posting_id, j.text into task
    from jobtrack_private.requests r join public.jobs j on j.id = r.job_id
    where r.lease = p_lease and r.mode = p_mode and r.leased_until > clock_timestamp()
    for update of r;
  if not found then return false; end if;
  -- Preserve the existing function signature and grants. Legacy workers
  -- send a course array and must never mark their results as current.
  if jsonb_typeof(p_courses) = 'object' then
    version := (p_courses->>'version')::integer;
    canonical := nullif(p_courses->'canonical_owned_skills', 'null'::jsonb);
    p_courses := p_courses->'courses';
  end if;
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
    recommendation_version = version, canonical_owned_skills = canonical,
    recommendation_status = p_status, courses = p_courses, lease = null, leased_until = null
    where job_id = task.job_id;
  return true;
end $$;

commit;
