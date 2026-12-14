# Sent Recipes Keep Their Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A recipe someone sends (alone or in a collection) or that one saves from a connected account arrives with all its gallery photos; every cover is one of the recipe's gallery photos; deleting a gallery photo never removes a file something else still shows.

**Architecture:** Gallery deletes move from the browser to `POST /api/account?action=delete-photo`, which deletes the row and passes the file to `removeUnusedFiles()`. Every path that sets a cover adds a gallery row for it when none names it (browser: `addCoverToGallery()`; server: `keepCoverInGallery()`), and migration 0096 does it once for the covers that have none. Copies get gallery rows naming the same files, written by a never-throwing `copyGallery()` beside `copyPictures()`; `adoptRecipe` does the same from the browser under RLS.

**Tech Stack:** Vercel functions (TypeScript), Supabase (service key on the server, RLS in the browser, pgTAP), React 19, Vitest, Playwright.

**Spec:** `docs/design/2026-12-14-gallery-copies.md`

## Global Constraints

- Branch `claude/gallery-copies-1797286287`, made from the head of `claude/picture-overview-fixes-179727185825772` (PR 2, ae1f850); the PR goes against master after PR 2 merges (merge master in; never rebase).
- No new `api/*.ts` file (11 of 12 used). One migration: `supabase/migrations/0096_cover_gallery_rows.sql`; `EXPECTED_SCHEMA` becomes `'0096'`.
- Gallery `source` values are the existing ones only: `upload` (a file in our bucket), `website`, `stock` (the picture search). No CHECK change.
- Every user-visible English text has German in `src/i18n/de/*.ts`, "du", never "Sie".
- Copying the gallery never fails or undoes an accept.
- Commits end with the two trailer lines (`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, `Claude-Session: https://claude.ai/code/session_01VZVEARXsuM4KZKSVh9AhBm`). No model ids anywhere in the repo.
- pgTAP cannot run in this container (no Docker); the CI `rls` job runs it. Write SQL tests carefully against the migration's own text.

## Review Focus

1. **The sender deletes a photo a copy shows**: the sender's row goes, the file stays, the copy still shows it. (Task 1.)
2. **The photo deleted is the recipe's cover**: the file stays, since the cover names it. (Task 1.)
3. **Editing a recipe whose cover is already a gallery row**: saving adds no second row (the form today pushes the cover address as a `website` row on every save). (Task 2.)
4. **A collection accepted after a failure, or containing a recipe the recipient already had**: no gallery rows are copied twice or onto a recipe the recipient already had. (Task 3.)
5. **The backfill run twice, or a recipe whose `image_url` is `''` or null**: the second run adds nothing; an empty cover gets no row. (Task 2.)

---

### Task 1: Delete a gallery photo through the server

**Files:**
- Modify: `api/_lib/recipeFiles.ts` (`deletePhotoAndFile`), `api/account.ts` (route), `src/hooks/useRecipeImages.ts` (`deleteImage`), `tests/e2e/photoGallery.spec.ts` (its mock answers the new route)
- Test: `api/_lib/recipeFiles.test.ts`, `api/accountDeletePhoto.test.ts` (new)

**Interfaces:**
- Produces: `deletePhotoAndFile(supabase: SupabaseClient, imageId: string, userId: string): Promise<{ removedFile: boolean } | 'not-found' | 'forbidden'>`; route `POST /api/account?action=delete-photo` with `{ imageId: uuid }` (strict): 401 without a person, 400 bad body, 404 `{ error: 'Not found' }`, 403 `{ error: 'Forbidden' }` when the row's `user_id` is not the caller, 200 `{ removedFile }`.

- [ ] **Step 1: Failing tests** in `api/_lib/recipeFiles.test.ts` (its in-memory database): `deletePhotoAndFile` removes the row and its unused file; keeps the file when another recipe's gallery row names it (by `storage_path`); keeps the file when a recipe's `image_url` names it; an external row (`storage_path` null, outside address) removes the row and calls storage remove with nothing; a row with `storage_path` null whose `url` is in our bucket (a link import's copied picture) has its file found from the url; a row of another person is `'forbidden'` and stays; an unknown id is `'not-found'`. In `api/accountDeletePhoto.test.ts`: 401, 400 (missing id, extra key), 404, 403, 200 with `removedFile`, and that the route is handled before anything an admin check would refuse (a non-admin gets 200).
- [ ] **Step 2: Run** `npx vitest run api/_lib/recipeFiles.test.ts api/accountDeletePhoto.test.ts` → FAIL (function and route missing).
- [ ] **Step 3: Implement** `deletePhotoAndFile` (read the row `id, user_id, url, storage_path`; ownership; delete by id, error throws; the file is `storage_path ?? ourFilePath(url)`; `removeUnusedFiles(supabase, [path])` when there is one) and the route beside `delete-recipe` (`return await` inside the `try`, as every route there).
- [ ] **Step 4: Browser**: `useRecipeImages.deleteImage` posts to the route with `apiFetch` and no longer calls `supabase.storage…remove`; a non-OK answer shows `t('Could not remove the photo.')`; the success toast and the local list update stay as they are. Update the e2e mock in `photoGallery.spec.ts` so its delete cases answer the route (and record the deleted id from the POST body), and add one case: deleting a photo sends `delete-photo` with its id and no storage request.
- [ ] **Step 5: Run** the two vitest files, `npx playwright test tests/e2e/photoGallery.spec.ts --trace off`, `npm run lint`, `npm run build` → PASS.
- [ ] **Step 6: Commit** `Photos: deleting one from the gallery keeps its file while anything else shows it`.

### Task 2: Every cover is a gallery row

**Files:**
- Create: `supabase/migrations/0096_cover_gallery_rows.sql`, `supabase/tests/cover_gallery_rows.test.sql`
- Modify: `api/_lib/systemCheck.ts` (`EXPECTED_SCHEMA`), `api/_lib/sketch.ts` (`keepCoverInGallery` source), `api/_lib/shortcutImport.ts` (`importPage`), `src/hooks/useRecipeImages.ts` (`addCoverToGallery`), `src/components/RecipeForm.tsx` (`handleSubmit`), `src/store/recipeStore.ts` (the `/api/find-image` result)
- Test: `api/_lib/sketch.test.ts`, `api/shortcutImport.test.ts`, `src/store/recipeStore.test.ts`, `tests/e2e/editInRecipe.spec.ts`, `api/_lib/systemCheck.test.ts` (unchanged; it fails until the constant is bumped)

**Interfaces:**
- Produces:
  - `public.cover_gallery_rows() returns integer` — `security definer`, `set search_path = ''`, revoked from `public, anon, authenticated`, executable by `service_role` (as `scenes_from_drawings()` in 0093). Inserts one `recipe_images` row for every recipe whose `image_url` is non-empty and named by no row of that recipe (compared by `url`): `user_id` the recipe's owner, `storage_path` and `source` decided as 0046's seed did (our bucket `%/storage/v1/object/public/recipe-images/%` → the path after `/recipe-images/` and `upload`; `%images.unsplash.com%` → null and `stock`; else null and `website`), `sort_order` 0. Returns how many rows it added. The migration ends with `select public.cover_gallery_rows();`.
  - `keepCoverInGallery(supabase, recipe: { id: string; user_id: string | null; image_url: string }, source?: 'upload' | 'website' | 'stock'): Promise<void>` — `source` defaults to `upload` for our bucket, else `website` (today it always writes `upload`; its one caller, `firstScene`, passes own uploads only, so nothing changes for it).
  - `addCoverToGallery(recipeId: string, userId: string, url: string, source: RecipeImageSource): Promise<void>` in `src/hooks/useRecipeImages.ts` — reads `recipe_images` by `recipe_id` and `url`, and when none, inserts `{ recipe_id, user_id, url, storage_path, source, sort_order: 0 }` with `storage_path` the path in our bucket for an address there, else null; throws on a database error.

- [ ] **Step 1: Failing tests**:
  - `cover_gallery_rows.test.sql` (pgTAP, fixtures as the other files under `supabase/tests/` make them): a recipe whose cover is in our bucket and in no row gets one row with that `storage_path`, `source` `upload`, the owner's `user_id`, `sort_order` 0; an outside address gets `website` and a null path; an Unsplash address `stock`; a recipe whose cover a row already names gets nothing; `image_url` `''` and null get nothing; the function's return value counts the rows; a second call returns 0; `anon` and `authenticated` cannot execute it.
  - `sketch.test.ts`: `keepCoverInGallery` writes `website` and a null path for an outside address, `upload` and the path for our bucket, and the given `source` when one is passed.
  - `shortcutImport.test.ts`: a page import whose recipe has a picture adds one gallery row naming the saved `image_url` with source `website`; a page import without a picture adds none; a failure to add the row still saves the import (`status: 'saved'`).
  - `recipeStore.test.ts`: when `/api/find-image` answers an address, the store updates the cover and adds a `recipe_images` row with source `stock`; an answer without an address adds none.
  - `editInRecipe.spec.ts`: editing a recipe whose cover a gallery row already names and saving sends no insert to `recipe_images`; a new recipe saved with an address typed into the picture field sends one insert with that address and source `website`.
- [ ] **Step 2: Run** `npx vitest run api/_lib/sketch.test.ts api/shortcutImport.test.ts src/store/recipeStore.test.ts api/_lib/systemCheck.test.ts` and `npx playwright test tests/e2e/editInRecipe.spec.ts --trace off` → FAIL.
- [ ] **Step 3: Implement**: the migration and `EXPECTED_SCHEMA = '0096'`; the `source` parameter; in `importPage`, after the recipe is saved and when its `image_url` is non-empty, `keepCoverInGallery(…, 'website')` in its own `try` (a failure is captured and does not fail the import); `addCoverToGallery`; in `RecipeForm.handleSubmit`, the `else if (imageUrl)` branch no longer pushes a gallery row — after the uploads are attached, a non-empty `finalImageUrl` goes through `addCoverToGallery(savedId, userId, finalImageUrl, isOwnPhotoUrl(finalImageUrl, import.meta.env.VITE_SUPABASE_URL) ? 'upload' : 'website')` inside the same `try` whose failure shows the existing toast; in `recipeStore`, after the cover update for a `find-image` answer, `addCoverToGallery(savedId, userId, imageUrl, 'stock')`, its failure only `console.warn`ed.
- [ ] **Step 4: Run** the files of Step 2, `npm run lint`, `npm run build` → PASS.
- [ ] **Step 5: Commit** `Photos: every cover is one of the recipe's photos`.

### Task 3: Copies take the gallery along

**Files:**
- Modify: `api/_lib/pictureCopies.ts` (`copyGallery`), `api/share.ts` (accept), `api/_lib/collectionShare.ts` (accept), `src/lib/adoptRecipe.ts`, `src/lib/changelog.ts` + German in `src/i18n/de/admin.ts`, `CLAUDE.md`
- Test: `api/_lib/pictureCopies.test.ts`, `api/share.test.ts`, `api/_lib/collectionShare.test.ts`, `src/lib/adoptRecipe.test.ts` (new)

**Interfaces:**
- Consumes: Task 1's route and Task 2's `keepCoverInGallery` / `addCoverToGallery` and `cover_gallery_rows()` (CLAUDE.md names them).
- Produces: `copyGallery(supabase: SupabaseClient, input: { fromRecipeId: string; toRecipeId: string; ownerOfCopy: string }): Promise<void>` — never throws.

- [ ] **Step 1: Failing tests**:
  - `pictureCopies.test.ts`: `copyGallery` writes one row per original row, in `sort_order, created_at` order, with `recipe_id` the copy, `user_id` the new owner, `url`, `storage_path`, `source`, `sort_order` kept; nothing when the original has none; when no copied row names the copy's `image_url`, it adds that cover as a row (`keepCoverInGallery`); a failed read or insert resolves without throwing and logs.
  - `share.test.ts`: an accepted recipe share copies the gallery onto the new recipe; a failing gallery copy still answers 200.
  - `collectionShare.test.ts`: each copied recipe gets its gallery; a recipe the recipient already had (`alreadyHad`) gets none.
  - `adoptRecipe.test.ts`: after the copy is inserted, the original's gallery rows are inserted for the new recipe with `user_id` the adopter, and the copy's cover is added when no copied row names it; a failing gallery read or insert still returns the new id.
- [ ] **Step 2: Run** those four files → FAIL.
- [ ] **Step 3: Implement**: `copyGallery` beside `copyPictures`; call it after `copyPictures` in `api/share.ts`'s accept and per copied recipe in `acceptCollectionShare`; in `adoptRecipe`, read `recipe_images` of the original (`url, storage_path, source, sort_order`, same order), insert them for the copy, then `addCoverToGallery` for the copy's cover, ignoring a failure.
- [ ] **Step 4: Release note** (new first entry, id = newest + 1 day, `date` the day it ships), title "Sent recipes keep their photos" → "Geschickte Rezepte behalten ihre Fotos"; items:
  - "A recipe someone sends you, alone or in a collection, now arrives with all its photos, not only the cover." → "Ein Rezept, das dir jemand schickt, allein oder in einer Sammlung, kommt jetzt mit allen Fotos an, nicht nur mit dem Titelbild."
  - "Saving a connected account's recipe to your own takes its photos too." → "Speicherst du ein Rezept eines verbundenen Kontos bei dir, kommen seine Fotos mit."
  - "A recipe's cover is now always among its photos, so you can switch back to it from a painting." → "Das Titelbild eines Rezepts ist jetzt immer bei seinen Fotos, so kannst du vom Gemälde jederzeit zurück zum Foto wechseln."
  - "Deleting a photo from your recipe no longer removes it from the copies you have sent." → "Löschst du ein Foto aus deinem Rezept, verschwindet es nicht mehr aus den Kopien, die du verschickt hast."
- [ ] **Step 5: CLAUDE.md**: the `RecipeGallery` / `PhotoViewer` line, `recipeFiles.ts`, `sketch.ts` and `pictureCopies.ts` lines, the `account.ts` endpoint list (`delete-photo`), the `recipe_images` description in Architecture (every cover is a row, 0096), "Deleting a recipe removes its files" (the gallery leftover it lists is fixed), "What a person can do with a recipe's pictures" → Copies, `share.ts`, `EXPECTED_SCHEMA` `'0096'`, and a line like 0093's: **run `select public.cover_gallery_rows()` once more after the new build is live** (a cover the old build set between the migration and the deploy otherwise stays outside the gallery).
- [ ] **Step 6: Full run**: `npm run lint`, `npm run build`, `npm run test`, `npx playwright test --trace off` → PASS.
- [ ] **Step 7: Commit** `Photos: a sent or saved recipe arrives with all its photos`.
