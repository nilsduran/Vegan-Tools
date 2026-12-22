-- Migration: 202612220002_half_leaf_reviews.sql
-- Description: Accept reviews with half a leaf.
--
-- The app rates from 0.5 in 0.5 steps, but restaurant_reviews.leaves_score was an integer:
-- a 4.5 failed with 22P02 and the review was lost. Existing whole scores stay the same.

alter table public.restaurant_reviews
  alter column leaves_score type numeric(2, 1);
