-- Run once as the migration owner. Grant this role to a dedicated login
-- provisioned outside the repository. Do not grant direct table access.
create role jobtrack_worker nologin;
grant usage on schema jobtrack_private to jobtrack_worker;
grant execute on function jobtrack_private.claim(text),
  jobtrack_private.finish(uuid, text, jsonb, text, jsonb) to jobtrack_worker;
