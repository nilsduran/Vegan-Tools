-- Migration: 202612230101_backup_restore.sql
-- Description: What scripts/backup.mjs needs to copy and to restore (docs/backup.md).
--
-- 1. Grants. Since 30 October 2026 Supabase no longer gives the API access to new
--    tables: each one needs an explicit grant, or every request fails with
--    "permission denied" (https://github.com/orgs/supabase/discussions/45329). Tables created
--    before that date kept theirs, so in production this only changes
--    usage_counters. In a new project, where a copy would be restored after a
--    disaster, without these grants the API could not read anything.
--    Every new table needs its own grant; scripts/support/backup.test.ts checks it.

grant select, insert, update, delete on table
  public.products,
  public.product_revisions,
  public.product_evidence,
  public.open_food_facts_cache,
  public.restaurant_menu_cache,
  public.menus,
  public.audit_events,
  public.venues,
  public.venue_events,
  public.venue_external_mappings,
  public.restaurant_reviews,
  public.restaurant_visits,
  public.user_top4,
  public.usage_counters
to service_role;

grant usage, select, update on all sequences in schema public to service_role;
grant execute on function public.increment_usage_counter(date, text, bigint) to service_role;

-- The four public tables that the keep-alive workflow reads.
grant select on table
  public.venues,
  public.restaurant_menu_cache,
  public.products,
  public.restaurant_reviews
to anon;

-- 2. Restore. Puts rows of a copy back with their original ids. A row that still
--    exists goes back to the values of the copy. Rows that are not in the copy are not
--    touched, and neither are columns added after the copy was made: only the columns
--    of the first row are written, so all the rows of a call must have the same ones.
--    The REST API cannot do it alone: venue_events and audit_events number their rows
--    by themselves and reject an id that comes from outside. Only the API's secret key
--    can call it, and that key can already write these tables.

create or replace function public.restore_backup_rows(p_table text, p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_table regclass := format('public.%I', p_table)::regclass;
  v_columns text;
  v_key text;
  v_updates text;
  v_identity text;
  v_sequence text;
begin
  select
    string_agg(quote_ident(a.attname), ', '),
    string_agg(quote_ident(a.attname), ', ') filter (where a.attnum = any (i.indkey)),
    string_agg(format('%1$I = excluded.%1$I', a.attname), ', ') filter (where a.attnum <> all (i.indkey)),
    max(a.attname::text) filter (where a.attidentity <> '')
  into v_columns, v_key, v_updates, v_identity
  from pg_attribute a
  join pg_index i on i.indrelid = a.attrelid and i.indisprimary
  where a.attrelid = v_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    and p_rows -> 0 ? a.attname::text;

  execute format(
    'insert into %1$s (%2$s) overriding system value
     select %2$s from jsonb_populate_recordset(null::%1$s, $1)
     on conflict (%3$s) do update set %4$s',
    v_table, v_columns, v_key, v_updates
  ) using p_rows;

  -- The next row must not reuse a restored number.
  if v_identity is not null then
    v_sequence := pg_get_serial_sequence(v_table::text, v_identity);
    execute format(
      'select setval(%1$L, greatest((select max(%2$I) from %3$s), (select last_value from %1$s)))',
      v_sequence, v_identity, v_table
    );
  end if;
end;
$$;

revoke all on function public.restore_backup_rows(text, jsonb) from public, anon, authenticated;
grant execute on function public.restore_backup_rows(text, jsonb) to service_role;
