-- The style every new picture of a dish is made in, chosen by the admin in
-- Admin → System, beside the image model (sketch_model, 0085).
--
-- The first pictures were a black marker doodle on cream paper; the owner
-- chose a still life after Cézanne on 2026-12-12 and asked to keep the choice
-- open. The styles and their prompts live in code (shared/sketchPrompt.ts),
-- this column holds the id of one. Like the models it is read from the global
-- row (id = 1) only and written only by the server with the service key: RLS
-- already keeps everyone off row 1 (settings_update, 0020).
--
-- No CHECK on the value, as on the model columns: an id the code no longer
-- offers is read as the first style, and a constraint would make every later
-- rename a migration that can fail on old rows.
--
-- null: the default style, the painted one (DEFAULT_SKETCH_STYLE in code);
-- the black marker stays on offer. Pictures already made keep theirs until
-- they are drawn again.

alter table public.settings
  add column if not exists sketch_style text;

comment on column public.settings.sketch_style is
  'Global row only: the id of the style new pictures of dishes are made in (shared/sketchPrompt.ts). null: the default, a still life after Cézanne.';
