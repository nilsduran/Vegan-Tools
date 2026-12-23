-- Migration: 202612220002_half_leaf_reviews.sql
-- Description: Accept reviews with half a leaf.
--
-- The app rates from 0.5 to 5 in 0.5 steps, but restaurant_reviews.leaves_score was an
-- integer from 1 to 5: a 4.5 or a 0.5 failed and the review was lost. Existing scores stay
-- the same, and running this twice does no harm.

alter table public.restaurant_reviews
  drop constraint if exists restaurant_reviews_leaves_score_check,
  alter column leaves_score type numeric(2, 1),
  add constraint restaurant_reviews_leaves_score_check
    check (leaves_score >= 0.5 and leaves_score <= 5);
