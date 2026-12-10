-- How the finished dish looks, in a sentence or two, for a drawn picture.
--
-- A recipe without a photo, or whose only picture is a handwritten card, is
-- shown with a letter on a coloured band. The plan is a simple drawing of the
-- dish instead, made by an image model from one fixed style and a description
-- of this dish. The description has to come from someone who knows the dish:
-- "Nussecken" says nothing to an image model, "triangular shortbread pastries
-- topped with caramelised hazelnuts, two corners dipped in dark chocolate"
-- does. So the AI writes it in the call that already tags the recipe after
-- every save (api/_lib/enrich.ts), no extra call. English, since image models
-- follow English best.
--
-- null: not written yet (recipes tagged before this migration; Admin →
-- System adds it). '': asked, and the model gave none.

alter table public.recipes
  add column if not exists dish_look text;

comment on column public.recipes.dish_look is
  'How the finished dish looks, one or two English sentences, written by the AI when the recipe is tagged; the subject of its drawn picture. null: not written yet.';
