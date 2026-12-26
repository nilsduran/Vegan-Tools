-- Migration: 202612250001_public_key_access.sql
-- Description: The public key (anon, and authenticated once signed in) only reads the four
--    tables of the keep-alive workflow. Everything else goes through the API, which checks
--    what is written and uses the secret key (service_role, not affected by any of this).
--
-- The web app only uses the public key to sign in. It can be run again without harm.
-- apps/api/src/real-schema.test.ts fails if a later migration opens anything else.

begin;

do $$
declare
  readable constant text[] := array['products', 'restaurant_menu_cache', 'restaurant_reviews', 'venues'];
  item record;
begin
  -- Only our own tables: the ones of an extension belong to somebody else.
  for item in
    select tablename from pg_tables where schemaname = 'public' and tableowner = current_user
  loop
    execute format('alter table public.%I enable row level security', item.tablename);
    execute format('revoke all on table public.%I from public, anon, authenticated', item.tablename);
  end loop;

  for item in
    select p.tablename, p.policyname
    from pg_policies p join pg_tables t using (schemaname, tablename)
    where p.schemaname = 'public' and t.tableowner = current_user
      and not (p.cmd = 'SELECT' and p.tablename = any (readable))
  loop
    execute format('drop policy %I on public.%I', item.policyname, item.tablename);
  end loop;
end
$$;

revoke all on all sequences in schema public from anon, authenticated;

grant select on table
  public.products,
  public.restaurant_menu_cache,
  public.restaurant_reviews,
  public.venues
to anon;

-- Tables created from now on start closed.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

commit;
