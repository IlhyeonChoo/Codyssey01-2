-- Run after all migrations as the database owner. No fixture survives.
begin;

insert into auth.users (id) values
  ('a0000000-0000-4000-8000-000000000001'), ('b0000000-0000-4000-8000-000000000002');
insert into jobtrack_private.local_analysis_users (user_id) values
  ('a0000000-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","is_anonymous":false}', true);

insert into public.profiles default values;
insert into public.jobs (id, posting_id, company, title, role, text, memo)
  values ('c0000000-0000-4000-8000-000000000003','manual-a','Test','Sample','Cloud','AWS','private');

do $$
declare
  j public.jobs;
  other_job public.jobs;
begin
  if public.can_use_local_analysis() is not true then
    raise exception 'local access missing for approved account';
  end if;
  select * into strict j from public.jobs;
  if (select owned_skills from public.profiles) is not null then
    raise exception 'new profile should be unconfigured';
  end if;
  if public.read_analysis(j.id, j.updated_at) is not null then
    raise exception 'analysis started without permission';
  end if;
  perform public.request_analysis(j.id, j.updated_at);
  perform public.request_analysis(j.id, j.updated_at);
  if public.read_analysis(j.id, j.updated_at)->>'status' is distinct from 'pending' then
    raise exception 'failed to enqueue';
  end if;
  perform public.request_analysis(j.id, j.updated_at, 'local');
  if public.read_analysis(j.id, j.updated_at)->>'mode' is distinct from 'local' then
    raise exception 'local inference was not selected';
  end if;
  begin
    perform public.request_analysis(j.id, j.updated_at, 'unknown');
    raise exception 'unknown analysis mode accepted';
  exception when check_violation then null; end;
  update public.profiles set owned_skills = '{}';
  if public.read_analysis(j.id, j.updated_at)->'owned_skills' <> '[]'::jsonb then
    raise exception 'empty is different from unconfigured';
  end if;
  begin
    update public.profiles set owned_skills = array[' '];
    raise exception 'blank skill accepted';
  exception when check_violation then null; end;
  begin
    perform public.request_analysis(j.id, j.updated_at - interval '1 day');
    raise exception 'stale request accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',
    '{"sub":"b0000000-0000-4000-8000-000000000002","is_anonymous":false}', true);
  if public.can_use_local_analysis() is not false then
    raise exception 'local access leaked to another account';
  end if;
  begin
    insert into jobtrack_private.local_analysis_users(user_id) values (auth.uid());
    raise exception 'client granted itself local access';
  exception when insufficient_privilege then null; end;
  insert into public.jobs (posting_id, company, title, role, text)
    values ('manual-b','Test','Sample','Cloud','Linux') returning * into other_job;
  perform public.request_analysis(other_job.id, other_job.updated_at);
  begin
    perform public.request_analysis(other_job.id, other_job.updated_at, 'local');
    raise exception 'unapproved local request accepted';
  exception when insufficient_privilege then null; end;
  if public.read_analysis(other_job.id, other_job.updated_at)->>'mode' is distinct from 'sample' then
    raise exception 'unapproved request replaced the sample queue entry';
  end if;
  if exists(select from public.profiles) then raise exception 'read other profile'; end if;
  update public.profiles set owned_skills = array['SQL'];
  if found then raise exception 'updated other profile'; end if;
  begin
    insert into public.profiles (user_id) values (j.user_id);
    raise exception 'impersonated profile';
  exception when insufficient_privilege then null; end;
  begin
    perform public.request_analysis(j.id, j.updated_at);
    raise exception 'requested foreign job';
  exception when insufficient_privilege then null; end;
  begin
    perform public.read_analysis(j.id, j.updated_at);
    raise exception 'read foreign analysis';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', j.user_id, 'is_anonymous', false)::text, true);
  begin
    perform public.request_analysis(other_job.id, other_job.updated_at, 'local');
    raise exception 'approved account requested local inference on a foreign job';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', j.user_id, 'is_anonymous', true)::text, true);
  if public.can_use_local_analysis() is not false then
    raise exception 'anonymous session allowed local inference';
  end if;
  begin
    perform public.request_analysis(j.id, j.updated_at, 'local');
    raise exception 'anonymous local request accepted';
  exception when insufficient_privilege then null; end;
  if exists(select from public.profiles) then raise exception 'anonymous profile read'; end if;
  begin
    perform public.read_analysis(j.id, j.updated_at);
    raise exception 'anonymous analysis read';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
do $$
begin
  if has_table_privilege('anon','public.profiles','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('anon','jobtrack_private.local_analysis_users','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated','jobtrack_private.local_analysis_users','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon','public.can_use_local_analysis()','EXECUTE')
    or not has_function_privilege('authenticated','public.can_use_local_analysis()','EXECUTE')
    or has_function_privilege('anon','public.request_analysis(uuid,timestamptz,text)','EXECUTE')
    or has_function_privilege('anon','public.read_analysis(uuid,timestamptz)','EXECUTE')
    or has_function_privilege('authenticated','jobtrack_private.claim(text)','EXECUTE')
    or has_function_privilege('anon','jobtrack_private.claim(text)','EXECUTE')
    or has_schema_privilege('authenticated','jobtrack_private','USAGE')
    or has_schema_privilege('anon','jobtrack_private','USAGE')
    then raise exception 'unexpected client grants'; end if;
end $$;
rollback;
