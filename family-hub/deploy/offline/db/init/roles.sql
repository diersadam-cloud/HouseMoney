-- Based on Supabase's self-hosting setup (docker/volumes/db/roles.sql): passwords for the service roles.
-- Roles that this deployment doesn't create (e.g. Edge Functions' supabase_functions_admin) are skipped.
\set pgpass `echo "$POSTGRES_PASSWORD"`
select set_config('familyhub.pgpass', :'pgpass', false);
do $$
declare r text;
begin
  foreach r in array array['authenticator', 'pgbouncer', 'supabase_auth_admin', 'supabase_functions_admin', 'supabase_storage_admin'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('alter user %I with password %L', r, current_setting('familyhub.pgpass'));
    end if;
  end loop;
end $$;
select set_config('familyhub.pgpass', '', false);
