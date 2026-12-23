-- A restaurant closes for everyone only when two different accounts report it
-- (POST /v1/restaurants/:id/edit). One row per place and account; deleting the
-- account deletes its reports. Only the API (service role) reads or writes.

create table if not exists public.venue_closure_reports (
  venue_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (venue_id, user_id)
);

alter table public.venue_closure_reports enable row level security;

-- Supabase no longer grants new tables to the API by default.
grant select, insert, update, delete on table public.venue_closure_reports to service_role;
