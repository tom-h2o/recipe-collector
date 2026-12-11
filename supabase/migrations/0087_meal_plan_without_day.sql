-- A dish in the plan without a day: "I want to cook this this week, I don't
-- know when yet, and I want to shop for it."
--
-- Such an entry has neither a date nor a meal; one is never set without the
-- other (meal_plan_day_and_meal_together). It stays in the plan, and on the
-- shopping list's basket, until it is given a day or removed.
--
-- The existing check on meal_type (0008) lets a null through, as every CHECK
-- does. The policies (0040) are by owner and unchanged.

alter table public.meal_plan alter column date drop not null;
alter table public.meal_plan alter column meal_type drop not null;

alter table public.meal_plan
  drop constraint if exists meal_plan_day_and_meal_together;
alter table public.meal_plan
  add constraint meal_plan_day_and_meal_together check ((date is null) = (meal_type is null));

comment on column public.meal_plan.date is
  'The day this dish is planned for; null (with meal_type null): planned without a day yet.';
comment on column public.meal_plan.meal_type is
  'Breakfast, Lunch, Dinner or Snack; null together with date: planned without a day yet.';
