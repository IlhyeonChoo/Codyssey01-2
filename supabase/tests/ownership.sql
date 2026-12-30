-- Run as postgres on a test project. All fixtures are rolled back.
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
begin
  insert into auth.users (id) values (a), (b);
  perform set_config('test.owner_a', a::text, true);
  perform set_config('test.owner_b', b::text, true);
end $$;

set local role authenticated;
do $$
declare
  a uuid := current_setting('test.owner_a')::uuid;
  b uuid := current_setting('test.owner_b')::uuid;
  job uuid;
  interest uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'is_anonymous', false)::text, true);
  insert into public.jobs (posting_id, company, title, role)
    values ('manual-1', 'Example', 'Position', 'Cloud') returning id into job;
  insert into public.interests (role) values ('Cloud') returning id into interest;
  update public.jobs set memo = 'private' where id = job;
  if not found then raise exception 'owner job update failed'; end if;
  update public.interests set active = false where id = interest;
  if not found then raise exception 'owner interest update failed'; end if;
  begin
    insert into public.jobs (posting_id, company, title, role)
      values ('manual-1', 'Example', 'Position', 'Cloud');
    raise exception 'duplicate posting allowed';
  exception when unique_violation then null; end;
  begin
    insert into public.interests (role, field) values (' ', '');
    raise exception 'empty interest allowed';
  exception when check_violation then null; end;
  begin
    update public.jobs set user_id = b where id = job;
    raise exception 'job transfer allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.interests set user_id = b where id = interest;
    raise exception 'interest transfer allowed';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'is_anonymous', false)::text, true);
  if exists (select from public.jobs where id = job)
    or exists (select from public.interests where id = interest)
    then raise exception 'foreign read allowed'; end if;
  update public.jobs set memo = 'forbidden' where id = job;
  if found then raise exception 'foreign job update allowed'; end if;
  update public.interests set active = true where id = interest;
  if found then raise exception 'foreign interest update allowed'; end if;
  delete from public.jobs where id = job;
  if found then raise exception 'foreign job delete allowed'; end if;
  delete from public.interests where id = interest;
  if found then raise exception 'foreign interest delete allowed'; end if;
  begin
    insert into public.jobs (user_id, posting_id, company, title, role)
      values (a, 'manual-2', 'Example', 'Invalid', 'Cloud');
    raise exception 'impersonated job insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.interests (user_id, field) values (a, 'Cloud');
    raise exception 'impersonated interest insert allowed';
  exception when insufficient_privilege then null; end;
  insert into public.jobs (posting_id, company, title, role)
    values ('manual-1', 'Example', 'Independent', 'Cloud');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'is_anonymous', true)::text, true);
  if exists (select from public.jobs) or exists (select from public.interests)
    then raise exception 'anonymous account read allowed'; end if;
  begin
    insert into public.interests (field) values ('Cloud');
    raise exception 'anonymous account insert allowed';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'is_anonymous', false)::text, true);
  delete from public.interests where id = interest and not active;
  if not found then raise exception 'owner interest delete failed'; end if;
  delete from public.jobs where id = job and memo = 'private';
  if not found then raise exception 'job lost, changed, or owner delete failed'; end if;
end $$;
reset role;
do $$
begin
  if has_table_privilege('anon', 'public.jobs', 'SELECT, INSERT, UPDATE, DELETE')
    or has_table_privilege('anon', 'public.interests', 'SELECT, INSERT, UPDATE, DELETE')
    then raise exception 'anon table grants detected'; end if;
end $$;
rollback;
