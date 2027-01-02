-- Supabase preinstalls pgcrypto in the extensions schema, so `create extension
-- if not exists pgcrypto` is a no-op there and public stays without
-- gen_random_bytes. RPCs pinned to search_path = public then fail at runtime.
-- Expose a thin wrapper only when public lacks the function.
do $$
begin
  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'gen_random_bytes'
  ) and exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'extensions' and p.proname = 'gen_random_bytes'
  ) then
    create function public.gen_random_bytes(integer)
    returns bytea
    language sql
    volatile
    parallel safe
    as $fn$ select extensions.gen_random_bytes($1) $fn$;
  end if;
end
$$;