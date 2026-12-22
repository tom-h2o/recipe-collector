# Editing a translation

Approved 2026-12-22 ("Ja, bau das so").

## Why

A recipe translated into German showed "Kein Butter, kein Huhn" for "No Butter, No Chicken", and **Edit recipe** opened only the English original. A translation could be deleted and made again, never corrected.

## What a person sees

- **Edit recipe** in the ⋯ menu edits the language on screen. While a stored translation is shown, the menu entry reads **Edit translation** and opens an editor for the translation: title, description, ingredients (amount, name, details, part) and steps.
- Above the fields: "You are editing the German translation." with **Edit the original**, which closes this editor and opens the recipe editor as before.
- Photos, tags, servings, times, notes and source belong to the recipe and are not in this editor.
- Saving keeps the recipe open, showing the corrected text; a failure is said in the editor (`role="alert"`), the fields kept.
- Owner only, like **Edit recipe**: a connected account's recipe offers neither.
- The edit stays until the translation is deleted and made again. Editing the original later does not change the translation.

## How

- **Migration 0099**: an owner-only `update` policy on `recipe_translations` (as 0064's delete policy), and `update` granted to `authenticated` on `title, description, ingredients, instructions` only, so `recipe_id` and `language_code` cannot be moved. The search trigger (0080) already runs on update. pgTAP: owner may, a connected account and a stranger may not, the language column cannot be changed.
- **Saving** (`useRecipeTranslations().update`): an update asking for the row back (`.select('*')`), since a refused update is silent; no row is a failure.
- **Three places** stay in step: the row, App's `useTranslationCache` (`onTranslationCached`), and `RecipeDetail`'s `translation` state.
- **Editor**: `TranslationForm`, nested inside `RecipeDetail` like the other sheets. The ingredient rows are moved out of `RecipeForm` into `IngredientRowsEditor` and used by both. A translation stored before parts existed shows the original's parts (`withGroupFrom`), and saving stores them.
- `EXPECTED_SCHEMA` → `'0099'`, a release note, German texts, `CLAUDE.md`, an e2e spec.

## Approaches considered

1. **The recipe editor in a translation mode** (`RecipeForm` with a flag hiding photo, times, language and source): one editor, but the 960-line form gains a second save path and a dozen conditions.
2. **A small translation editor sharing the ingredient rows** (chosen): one save path each, the rows written once.
3. **Edit in place on the recipe**: no form, but steps and ingredient parts are awkward to edit inline on a phone.
