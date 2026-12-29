-- Migration: 202612290002_dish_hearts.sql
-- Description: A heart on a dish of a visit: "this dish I really liked" (issue 122).
--
-- A heart belongs to a visit, so it goes with the visit (and with the account, which
-- deletes its visits). Each person counts at most one heart per dish of a restaurant,
-- even across several visits. Only the API (service role) reads or writes it.
--
-- Not applied by the code yet: nothing reads or writes this table until the API change
-- that follows. Safe to run before that change.

create table if not exists public.dish_hearts (
  visit_id uuid not null references public.restaurant_visits(id) on delete cascade,
  user_id text not null,
  restaurant_id text not null,
  -- The dish as the visit lists it (restaurant_visits.dishes_tried).
  dish text not null check (length(dish) between 1 and 200),
  created_at timestamp with time zone not null default now(),
  primary key (visit_id, dish)
);

-- One heart per person and dish of a restaurant, whatever the visit it was put on.
create unique index if not exists idx_dish_hearts_once_per_person
  on public.dish_hearts(user_id, restaurant_id, dish);

create index if not exists idx_dish_hearts_restaurant on public.dish_hearts(restaurant_id, dish);

alter table public.dish_hearts enable row level security;

-- Only the API (service role) reads or writes, as with dish_reports: no policy for the
-- public key or for accounts, and no grant to them.
revoke all on table public.dish_hearts from public, anon, authenticated;
grant select, insert, update, delete on table public.dish_hearts to service_role;
