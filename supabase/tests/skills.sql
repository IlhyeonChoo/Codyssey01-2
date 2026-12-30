-- Run after all migrations as the database owner. No fixture survives.
begin;

insert into auth.users (id) values
  ('a0000000-0000-4000-8000-000000000001'), ('b0000000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","is_anonymous":false}', true);

insert into public.profiles default values;
insert into public.jobs (id, posting_id, company, title, role, text, memo)
  values ('c0000000-0000-4000-8000-000000000003','manual-a','Test','Sample','Cloud','AWS','private');

do $$
declare
  j public.jobs;
begin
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
  perform set_config('request.jwt.claims', json_build_object('sub', j.user_id, 'is_anonymous', true)::text, true);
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
    or has_function_privilege('anon','public.request_analysis(uuid,timestamptz,text)','EXECUTE')
    or has_function_privilege('anon','public.read_analysis(uuid,timestamptz)','EXECUTE')
    or has_schema_privilege('authenticated','jobtrack_private','USAGE')
    or has_schema_privilege('anon','jobtrack_private','USAGE')
    then raise exception 'unexpected client grants'; end if;
end $$;
rollback;
