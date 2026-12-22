-- Let an owner correct a stored translation.
--
-- recipe_translations had select (0074) and delete (0064) policies and no
-- update: a translation could be thrown away and made again, never corrected.
-- "No Butter, No Chicken" came back as "Kein Butter, kein Huhn", and the name
-- the owner wanted could only be had by changing the English original.
--
-- Owner only, like the delete: a connected account reads the recipe and its
-- translations, but connected recipes are read-only everywhere in the app.
--
-- Column privileges limit the browser to the text. recipe_id and
-- language_code stay as the server wrote them, so a row cannot be moved onto
-- another recipe (which the policy's check would allow for a second recipe of
-- the same owner) or another language (which would collide with, or stand in
-- for, a translation the reader never asked for).
--
-- recipes.translation_search follows an update by itself
-- (recipe_translations_search, 0080).

drop policy if exists "translations_update" on public.recipe_translations;
create policy "translations_update"
  on public.recipe_translations for update
  to authenticated
  using (
    exists (
      select 1
      from public.recipes r
      where r.id = recipe_translations.recipe_id
        and r.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.recipes r
      where r.id = recipe_translations.recipe_id
        and r.user_id = auth.uid()
    )
  );

revoke update on public.recipe_translations from authenticated;
grant update (title, description, ingredients, instructions) on public.recipe_translations to authenticated;

-- What the app reads a translation as. Not valid: rows already stored are
-- not checked (they came from the server's own schema); every change is.
alter table public.recipe_translations
  drop constraint if exists recipe_translations_ingredients_list;
alter table public.recipe_translations
  add constraint recipe_translations_ingredients_list
  check (jsonb_typeof(ingredients) = 'array') not valid;

alter table public.recipe_translations
  drop constraint if exists recipe_translations_title_present;
alter table public.recipe_translations
  add constraint recipe_translations_title_present
  check (length(btrim(title)) > 0) not valid;
