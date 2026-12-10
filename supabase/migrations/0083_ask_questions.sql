-- Questions for "Ask about this recipe" that fit the recipe.
--
-- The sheet offered the same four starting points for every dish ("Missing
-- ingredient", "Only frozen", "Make ahead", "Vegetarian"), which read as
-- generic and was sometimes wrong: a vegetarian pizza was offered "How do I
-- make this vegetarian?". Which questions suit a dish (the pizza stone, an
-- overnight dough, the oven's top heat) is knowledge, not something rules over
-- the ingredient list can find, so the AI writes them: in the same call that
-- tags the recipe after every save (api/_lib/enrich.ts), no extra call.
--
-- Stored per recipe as a list of up to three items, each in both of the app's
-- languages:
--   [{ "en": { "label": "No pizza stone?", "question": "Can I bake this on a tray instead of a stone?" },
--      "de": { "label": "Kein Pizzastein?", "question": "Kann ich das auf einem Blech statt auf einem Stein backen?" } }]
-- null: not written yet (recipes tagged before this migration; Admin →
-- System adds them). [] : asked, and the model gave none; the app then shows
-- its general starting points.

alter table public.recipes
  add column if not exists ask_questions jsonb;

comment on column public.recipes.ask_questions is
  'Up to three questions for "Ask about this recipe", each {en,de} with {label,question}, written by the AI when the recipe is tagged. null: not written yet.';
