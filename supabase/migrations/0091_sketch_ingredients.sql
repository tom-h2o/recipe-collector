-- Up to three raw ingredients drawn beside a dish, so its drawing says what
-- kind of dish it is.
--
-- A drawing of a chocolate mousse is a brown blob in a glass, and a drawing
-- of cinnamon-roll biscuits could be any biscuits: the marker style has no
-- colour or texture to tell them apart. A cookbook photo solves this by laying
-- what makes the dish beside it (a broken bar of chocolate, two cinnamon
-- sticks). The AI picks those in the call that already tags the recipe after
-- every save (api/_lib/enrich.ts), and the drawing prompt
-- (shared/sketchPrompt.ts) places them beside the dish, smaller, in the same
-- style. Only what sets the dish apart from its plain version, never flour,
-- butter or eggs. English, like dish_look, since image models follow English
-- best; each entry as it is drawn ("two cinnamon sticks").
--
-- null: not chosen yet (recipes tagged before this migration; Admin → System
-- → Add search words and questions adds it). '{}': asked, none fits.
-- Drawings made before this keep their picture until someone draws again.

alter table public.recipes
  add column if not exists sketch_ingredients text[];

comment on column public.recipes.sketch_ingredients is
  'Up to three raw ingredients, in English as they are drawn, laid beside the dish in its drawn picture; chosen by the AI when the recipe is tagged. null: not chosen yet; empty: none fits.';
