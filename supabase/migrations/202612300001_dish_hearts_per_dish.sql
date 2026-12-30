-- Migration: 202612300001_dish_hearts_per_dish.sql
-- Description: A heart belongs to a dish, not to a visit (issue 122).
--
-- One heart per person, restaurant and dish, put from the restaurant page, its menu or the
-- diary. visit_id is no longer written; it stays, empty, so that the API from before this
-- change keeps working until the new one is deployed. Hearts are deleted with the account
-- by the API.

alter table public.dish_hearts drop constraint dish_hearts_pkey;
alter table public.dish_hearts alter column visit_id drop not null;
alter table public.dish_hearts
  add constraint dish_hearts_pkey primary key using index idx_dish_hearts_once_per_person;
