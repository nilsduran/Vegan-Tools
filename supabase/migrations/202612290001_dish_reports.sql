-- Migration: 202612290001_dish_reports.sql
-- Description: Reports that a dish of a menu is wrongly classified (issue 146).
--
-- No account is needed, and nothing says who sent a report: no user id, no IP. A report
-- changes nothing on the menu; it waits here until someone reviews it and sets handled_at
-- (docs/dish-reports.md has the statements). Only the API (service role) reads or writes.

create table if not exists public.dish_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- Empty for a menu that was scanned or uploaded without choosing a restaurant.
  place_id text,
  place_name text not null,
  menu_id text not null,
  -- Where the menu was read, when it was a website.
  menu_url text,
  section text not null,
  dish text not null,
  -- What the app was showing.
  verdict text not null,
  note text,
  handled_at timestamptz
);

create index if not exists idx_dish_reports_created on public.dish_reports (created_at desc);

alter table public.dish_reports enable row level security;

revoke all on table public.dish_reports from public, anon, authenticated;
grant select, insert, update, delete on table public.dish_reports to service_role;
grant usage, select, update on sequence public.dish_reports_id_seq to service_role;
