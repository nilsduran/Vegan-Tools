-- Migration: 202612290002_dish_hearts.sql
-- Description: A heart on a dish of a visit: "this dish I really liked" (issue 122).
--
-- A heart belongs to a visit, so it goes with the visit (and with the account, which
-- deletes its visits). Each person counts at most one heart per dish of a restaurant,
-- even across several visits. The restaurant page reads the counts through the API
-- (service role), so the only reads a user makes directly are of their own hearts.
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

create policy "users can read their own dish hearts"
  on public.dish_hearts for select
  using (auth.uid()::text = user_id or auth.role() = 'service_role');

create policy "users can add their own dish hearts"
  on public.dish_hearts for insert
  with check (auth.uid()::text = user_id or auth.role() = 'service_role');

create policy "users can remove their own dish hearts"
  on public.dish_hearts for delete
  using (auth.uid()::text = user_id or auth.role() = 'service_role');
