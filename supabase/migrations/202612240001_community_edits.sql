-- Migration: 202612240001_community_edits.sql
-- Description: Corrections to restaurants and dishes, and added restaurants, for everyone (issue 41).
-- Ready for corrections to scanned products too: a row is about a place or about a product.
--
-- Every change is a new row and what people see is computed from the rows that are not undone
-- (apps/api/src/community-edits.ts). To undo, set undone_at: docs/backup.md has the statements.
-- place_id has no foreign key because most places come from the map and are not in "venues"; the
-- name and position are kept to recognise the same place when another provider returns it.
-- Deleting an account keeps its corrections without saying whose they were.
-- Only the API (service role) reads or writes.

create table if not exists public.community_edits (
  id bigint generated always as identity primary key,
  place_id text,
  place_name text,
  latitude double precision,
  longitude double precision,
  -- The dish's name without accents or punctuation; empty when the change is about the place.
  dish text,
  -- The barcode or the web address that was scanned.
  product_code text,
  user_id uuid references auth.users(id) on delete set null,
  changes jsonb not null,
  note text,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  constraint community_edits_about_check check (
    case when product_code is null
      then place_id is not null and place_name is not null and latitude is not null and longitude is not null
      else place_id is null and dish is null
    end
  )
);

create index if not exists idx_community_edits_user on public.community_edits (user_id, created_at desc);

alter table public.community_edits enable row level security;

grant select, insert, update, delete on table public.community_edits to service_role;
grant usage, select, update on sequence public.community_edits_id_seq to service_role;

-- Saves one change, or returns null when the account has reached its daily limit. The lock makes
-- requests sent at the same time count one after the other. Undone changes count too.
create or replace function public.add_community_edit(
  p_place_id text,
  p_place_name text,
  p_latitude double precision,
  p_longitude double precision,
  p_dish text,
  p_product_code text,
  p_user_id uuid,
  p_changes jsonb,
  p_note text,
  p_daily_limit integer
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  if (
    select count(*) from public.community_edits
    where user_id = p_user_id and created_at > now() - interval '24 hours'
  ) >= p_daily_limit then
    return null;
  end if;
  insert into public.community_edits (place_id, place_name, latitude, longitude, dish, product_code, user_id, changes, note)
  values (p_place_id, p_place_name, p_latitude, p_longitude, p_dish, p_product_code, p_user_id, p_changes, p_note)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.add_community_edit(text, text, double precision, double precision, text, text, uuid, jsonb, text, integer)
  from public, anon, authenticated;
grant execute on function public.add_community_edit(text, text, double precision, double precision, text, text, uuid, jsonb, text, integer)
  to service_role;
