# Picture styles and scenes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every recipe that shows a painted picture has scenes painted in seven styles, and each person sees it in their own style (or one chosen for that recipe), with a new scene, a repaint and every earlier picture available to everyone who can see the recipe, for themselves.

**Architecture:** Scenes and their pictures are rows of their own (`recipe_scenes`, `scene_pictures`), written only by the server. Each person's choices are rows of their own (`recipe_picture_choices`, `scene_picture_choices`). **Which picture a person sees is decided in one SQL function**, `public.picture_view(recipe, viewer)`, exposed to the browser as two PostgREST computed fields on `recipes` (`painting`, `painting_over_photo`) and one RPC for the overview (`my_picture_view`), so every surface that already selects recipes gets the viewer's picture by adding two names to its select. The person's own style is painted at once; the other styles go to Gemini's Batch mode (`picture_jobs`) and are collected later.

**Tech Stack:** Supabase Postgres (RLS, `security definer` SQL, pgTAP), Vercel functions (`api/account.ts` branches only), `@google/genai` 2.19 (`models.generateContent`, `batches.create` / `batches.get` with inlined requests), React + Zustand, Vitest, Playwright.

**Spec:** `docs/design/2026-12-13-picture-styles.md` (agreed with the owner on 2026-12-13). Trial prompts: `docs/design/2026-12-13-picture-styles-trial-prompts.md`.

## Global Constraints

- No new file in `api/` (11 of 12 Vercel functions used). New server routes are branches of `api/account.ts`; their logic lives in `api/_lib/`.
- Migration `supabase/migrations/0093_picture_scenes.sql`; `EXPECTED_SCHEMA = '0093'` in `api/_lib/systemCheck.ts`.
- Style ids and labels (English is the key; German in `src/i18n/de/`): `baroque` Baroque / Barock, `impressionism` Impressionism / Impressionismus, `cezanne` Post-Impressionism / Postimpressionismus (the existing id, so today's pictures keep their style), `cubism` Cubism / Kubismus, `pop` Pop Art / Pop Art, `modern` Modern / Moderne, `surprise` Surprise me / Überrasch mich. Order as listed. Default style: `cezanne`.
- Variants: `pop` → `frosting` Frosting / Zuckerguss, `screen-print` Screen print / Siebdruck, `sculpture` Sculpture / Skulptur; `modern` → `abstract` Abstract / Abstrakt, `illustration` Illustration / Illustration. No other style has variants.
- `marker` is no longer offered; a stored `marker` (style or file name) is still read as a style for legacy pictures.
- In the app a style is named by its epoch, never by a painter. No painter name in the release note. No name of a protected artist in any prompt (Warhol, Thiebaud, Oldenburg, anyone living or recently dead); Heda, Manet, Cézanne and Juan Gris may appear in prompts only.
- Every picture prompt keeps "No text, no letters, no numbers, no labels or printing on packaging, no people, no hands" and ends with "Landscape, 4:3." (`tests/unit/sketchPrompt.test.ts`).
- Switching style, choosing a scene that has every style, or choosing another picture of a style **never calls an AI**.
- One unit of the daily allowance (`checkRateLimit`) per person's tap that paints: Create a picture, New scene, Repaint, choosing a scene that lacks styles. Painting after a save and the admin backfill take nothing.
- A picture or scene is deleted only by the recipe owner's tap, and never while anyone sees it.
- Every AI call leaves exactly one `gemini_logs` row (a batch: one row per picture, at collection).
- New AI tasks `scene` and `surprise`: in `AiTask` / `AI_TASK_IDS` (both copies), in 0093's row-1 `task_models` (`scene` → `claude-sonnet-5-5`, `surprise` → `claude-opus-5-5`), in the list held by `tests/unit/everyTaskModel.test.ts`, with prompt builders in `api/_lib/prompts.ts`, entries in `promptCatalog()` and labels in `src/lib/promptLabels.ts`.
- A browser write that RLS may refuse asks for the row back (`.select()`), as everywhere in the store.
- No What's new entry for admin parts.
- `npm run build`, `npm run lint`, `npm run test` pass before each commit; the e2e suite before the last.

## Review Focus

1. **A style still in the batch.** A person whose style has no picture yet in the scene they see gets the gap rule's picture (admin default → owner's style → any), never an empty band, and the overview shows that style as "Being painted…". Pinned in Task 2 (pgTAP gap cases) and Task 10 (e2e).
2. **A batch that fails or expires.** Refused at creation, failed, cancelled or expired jobs are marked `failed` with the reason, sent again with the next batch at most twice (`tries < 3`), and counted on the admin card; nobody's view changes. Pinned in Task 6.
3. **Double taps.** A second tap on New scene, Repaint or Create a picture while one runs does nothing (one request, one unit). Pinned in Task 10.
4. **Deleting what someone else sees.** The owner deleting a scene or picture that a connected account shows gets 409 "Someone else shows this." and nothing is removed. Pinned in Task 7.
5. **A connection that ends.** The viewer's choices for the other side's recipes are removed by a trigger; the scenes they painted stay. Pinned in Task 2.

---

## File structure

| File | Responsibility |
|---|---|
| `shared/sketchPrompt.ts` (rewritten) | Styles, variants, `variantFor()`, `picturePrompt()`, `legacySetting()`; no network |
| `supabase/migrations/0093_picture_scenes.sql` | Tables, RLS, `picture_view` and friends, `get_shared_recipe` body, disconnect trigger, `scenes_from_drawings()` and its one run, row-1 task models |
| `supabase/tests/picture_scenes.test.sql` | pgTAP for all of 0093 |
| `api/_lib/scenes.ts` | Directions, `writeScene()`, `writeSurprise()` |
| `api/_lib/painting.ts` | `paintNow()`, `storePicture()`, `firstScene()` (replaces `drawDish` / `storeDrawing` / `illustrateRecipe` in `sketch.ts`) |
| `api/_lib/pictureBatch.ts` | `queueStyles()`, `collectBatches()` |
| `api/_lib/pictureActions.ts` | The person's actions behind `api/account.ts` |
| `api/_lib/pictureCopies.ts` | Copying scenes, pictures and choices with a shared recipe |
| `shared/recipePicture.ts` | Learns `painting` / `painting_over_photo` |
| `src/hooks/usePictureView.ts` | The overview's data and actions |
| `src/components/pictures/` | `PictureCollageTile`, `PictureOverview`, `StyleRow`, `OtherScenes`, `StyleLabel` |
| `src/components/SettingsPicturesStyle.tsx` | Settings → General → Style of your pictures |
| `src/components/SketchBackfill.tsx` (reworked) | Admin card: model, default style, backfill through batch, collect |

---

### Task 1: Styles, variants and the picture prompt

**Files:**
- Modify: `shared/sketchPrompt.ts`
- Delete: `api/_lib/evenPaper.ts`, `api/_lib/evenPaper.test.ts` (and `jpeg-js` / `pngjs` from `package.json` if nothing else imports them)
- Test: `tests/unit/sketchPrompt.test.ts` (rewrite)

**Interfaces:**
- Produces:
  - `type PictureStyleId = 'baroque' | 'impressionism' | 'cezanne' | 'cubism' | 'pop' | 'modern' | 'surprise'`
  - `interface PictureStyle { id: PictureStyleId; label: string; style: string; variants?: readonly PictureVariant[]; beside: string; last: string }`
  - `interface PictureVariant { id: string; label: string; style: string; flatGround: boolean }`
  - `PICTURE_STYLES: readonly PictureStyle[]` (order of Global Constraints), `PICTURE_STYLE_IDS`, `DEFAULT_SKETCH_STYLE = 'cezanne'`
  - `isPictureStyle(id: unknown): id is PictureStyleId` (false for `marker`)
  - `styleOfFile(url: string): string` (the `-<style>-` part of `sketches/<recipe>-<style>-<hex>.<ext>`; `'marker'` when there is none)
  - `variantFor(styleId: PictureStyleId, sceneId: string): string | null` (the same hash as today's `settingFor`, over `${sceneId}:variant`)
  - `picturePrompt(input: { style: PictureStyleId; variant?: string | null; scene: string; dishLook: string; ingredients?: readonly string[] | null }): string`
  - `surpriseTail(): string` (the fixed last paragraph appended to a Surprise me text: the no-text line and "Landscape, 4:3.")
  - `legacySetting(recipeId: string): string` (today's Cézanne setting sentence for that recipe, for repainting a legacy scene)
  - Removed: `sketchPrompt`, `settingFor`, `SKETCH_STYLES`, `sketchStyleFor`, `isSketchStyle`, `MARKER`. Their callers (`api/_lib/sketch.ts`, `api/_lib/promptCatalog.ts`, `src/hooks/useSketchStyle.ts`, `src/components/AdminRecipeView.tsx`) are pointed at `picturePrompt` with `scene: legacySetting(recipe.id)` in this task, until Tasks 5 and 12 rework them.

- [ ] **Step 1: Write the failing tests** in `tests/unit/sketchPrompt.test.ts`:

```ts
it('offers the seven styles in order, the Cézanne id kept', () => {
  expect(PICTURE_STYLE_IDS).toEqual(['baroque', 'impressionism', 'cezanne', 'cubism', 'pop', 'modern', 'surprise']);
  expect(isPictureStyle('marker')).toBe(false);
});
it('names no protected artist and no painter in a label', () => {
  const all = PICTURE_STYLES.flatMap((s) => [s.style, ...(s.variants ?? []).map((v) => v.style)]).join('\n');
  for (const name of ['Warhol', 'Thiebaud', 'Oldenburg', 'Lichtenstein', 'Hockney']) expect(all).not.toContain(name);
  for (const s of PICTURE_STYLES) expect(s.label).not.toMatch(/Heda|Manet|Cézanne|Gris/);
});
it.each(PICTURE_STYLE_IDS.filter((id) => id !== 'surprise'))('%s keeps the no-text rule and ends 4:3', (id) => {
  const p = picturePrompt({ style: id, variant: variantFor(id, 'scene-1'), scene: 'From directly above.', dishLook: 'A loaf.', ingredients: ['a banana'] });
  expect(p).toContain('No text, no letters, no numbers, no labels or printing on packaging, no people, no hands');
  expect(p.trim().endsWith('Landscape, 4:3.')).toBe(true);
  expect(p).toContain('From directly above.');
  expect(p).toContain('a banana');
});
it('picks a variant only for Pop Art and Modern, the same for the same scene', () => {
  expect(variantFor('baroque', 's')).toBeNull();
  expect(['frosting', 'screen-print', 'sculpture']).toContain(variantFor('pop', 's'));
  expect(variantFor('pop', 's')).toBe(variantFor('pop', 's'));
  expect(new Set(Array.from({ length: 60 }, (_, i) => variantFor('pop', `scene-${i}`))).size).toBe(3);
});
it('reads the style from a file name, marker when none', () => {
  expect(styleOfFile('https://x/storage/v1/object/public/recipe-images/sketches/abc-cezanne-1a2b3c4d.png')).toBe('cezanne');
  expect(styleOfFile('https://x/…/sketches/abc-1a2b3c4d.png')).toBe('marker');
});
it('keeps the legacy setting of a recipe', () => {
  expect(legacySetting('f9652c1e-fda8-4e72-843d-28309de9dd66')).toMatch(/^The dish stands on .+, with .+, in front of .+\.$/);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/sketchPrompt.test.ts`. Expected: FAIL (`PICTURE_STYLE_IDS` not exported).

- [ ] **Step 3: Implement** the interfaces above in `shared/sketchPrompt.ts`. Style texts come from the trial prompts file: Baroque, Impressionism, Still life after Cézanne, Cubism, Pop Art (painted → `frosting`, screen print → `screen-print`, a new `sculpture` text: the dish as an oversized soft sculpture of stitched vinyl and canvas on a plinth in a white gallery, 1960s Pop Art, no artist named), Modern (Abstract → `abstract`, Contemporary illustration → `illustration`). Each style text says only how it is painted: drop the settings the trial prompts carried (surface, cloth, background, light); the scene replaces them. A variant with `flatGround: true` (screen print, abstract, illustration, sculpture) gets the line "Keep the scene's viewpoint and moment; leave out its place." `surprise.style` is empty: its prompt is written per scene (Task 4) and `picturePrompt` throws for `surprise`. Prompt order: style (with variant), `The scene: <scene>`, `The dish: <dishLook>`, beside line (as today), last line. Remove `MARKER`, `onPaper`, the even-paper step in `drawDish`, and `evenPaper.ts`.

- [ ] **Step 4: Run** `npx vitest run tests/unit/sketchPrompt.test.ts && npm run build`. Expected: PASS, build green.

- [ ] **Step 5: Commit** `git commit -m "Pictures: seven styles with variants, prompts say only how a picture is painted"`.

---

### Task 2: Scenes, pictures, choices and who sees what (migration 0093, part 1)

**Files:**
- Create: `supabase/migrations/0093_picture_scenes.sql`
- Create: `supabase/tests/picture_scenes.test.sql`
- Modify: `api/_lib/systemCheck.ts` (`EXPECTED_SCHEMA = '0093'`), `api/_lib/supabase.ts` and `src/types.ts` (`AiTask` + `AI_TASK_IDS` gain `'scene' | 'surprise'`), `tests/unit/everyTaskModel.test.ts` (list)

**Interfaces:**
- Produces (SQL):
  - `recipe_scenes(id uuid pk default gen_random_uuid(), recipe_id uuid not null → recipes on delete cascade, scene text not null default '', title_en text not null, title_de text not null, direction text, kind text not null default 'scene' check (kind in ('scene','legacy')), created_at timestamptz not null default now(), created_by uuid → auth.users on delete set null)`; index on `(recipe_id, created_at desc)`.
  - `scene_pictures(id uuid pk, scene_id uuid not null → recipe_scenes on delete cascade, style text not null, variant text, url text not null, storage_path text, prompt text, created_at timestamptz not null default now(), created_by uuid → auth.users on delete set null)`; index on `(scene_id, style, created_at)`.
  - `picture_jobs(id uuid pk, scene_id uuid not null → recipe_scenes on delete cascade, style text not null, variant text, prompt text not null, batch_name text, status text not null default 'waiting' check (status in ('waiting','done','failed')), tries int not null default 0, error text, choose_for uuid → auth.users on delete set null, requested_at timestamptz not null default now(), collected_at timestamptz)`.
  - `recipe_picture_choices(user_id uuid → auth.users on delete cascade, recipe_id uuid → recipes on delete cascade, scene_id uuid → recipe_scenes on delete set null, style text, painting_over_photo boolean, primary key (user_id, recipe_id))`.
  - `scene_picture_choices(user_id uuid → auth.users on delete cascade, scene_id uuid → recipe_scenes on delete cascade, style text not null, picture_id uuid not null → scene_pictures on delete cascade, primary key (user_id, scene_id, style))`.
  - `public.picture_view(p_recipe uuid, p_viewer uuid) returns jsonb` — `security definer`, `stable`, `set search_path = ''`, executable by `service_role` only. Keys: `scene_id`, `style` (the style the picture is in), `wanted_style`, `own_style`, `recipe_style` (the viewer's choice for this recipe or null), `picture_id`, `url`, `variant`, `shown` (object style → picture id, for every style the seen scene has), `painting_over_photo`.
  - `public.painting(r public.recipes) returns text` and `public.painting_over_photo(r public.recipes) returns boolean` — computed fields, `security definer`, `stable`; viewer is `coalesce(auth.uid(), r.user_id)`; null unless the caller is the owner, linked to the owner (`public.linked_user_ids()`), or the service role. Executable by `authenticated`, `service_role`.
  - `public.my_picture_view(p_recipe uuid) returns jsonb` — RPC for the overview, same visibility rule, viewer `auth.uid()`.
  - `public.pictures_in_use(p_recipe uuid) returns table (scene_id uuid, picture_id uuid)` — what the owner and every user with a choice row for the recipe actually sees: their scene and the shown picture of each style in it, counted only when that person sees a painting at all (`painting_over_photo` true, or the recipe has no photo of the dish: `image_url` empty or `cover_shows_dish = false`). So a mistaken Create a picture on a recipe with a photo can be undone. `service_role` only.
  - `get_shared_recipe(token)`: same signature; `sketch_url` becomes `public.picture_view(r.id, r.user_id)->>'url'` (falling back to `r.sketch_url` when null), `cover_shows_dish` becomes `case when (owner's painting_over_photo) then false else r.cover_shows_dish end`.
  - Trigger `account_links_forget_choices` after delete on `account_links`: deletes each side's `recipe_picture_choices` / `scene_picture_choices` for the other side's recipes.
  - Row 1: `task_models` gains `scene: 'claude-sonnet-5-5'`, `surprise: 'claude-opus-5-5'` where missing; `sketch_style = null` where it is `'marker'`.
  - Comment on `settings.sketch_style`: on a person's own row their own style; on the global row the default for everyone who has not chosen.

**Resolution rules of `picture_view`** (the only place they live):
1. `own_style` = viewer's `settings.sketch_style`, else row 1's, else `'cezanne'`.
2. `wanted_style` = viewer's `recipe_picture_choices.style`, else `own_style`.
3. Scene = viewer's choice `scene_id`, else the owner's, else the newest scene (`created_at`) of the recipe with at least one picture whose `created_by` is the owner or null. Scenes made by anyone else are never a default.
4. Style = `wanted_style` if the scene has a picture in it; else row 1's style; else the owner's `own_style`; else the style of the scene's oldest picture.
5. Picture of that style = viewer's `scene_picture_choices`, else the owner's, else the oldest picture of that style in the scene. `shown` applies rule 5 to every style the scene has.
6. `painting_over_photo` = viewer's choice row value if not null, else the owner's, else null.

- [ ] **Step 1: Write the failing pgTAP file** `supabase/tests/picture_scenes.test.sql`, seeding as the superuser and asserting as `authenticated` (the `set_config('request.jwt.claims', …)` pattern of `security_review.test.sql`). Cases (one `is()` / `ok()` / `throws_ok()` each):
  - owner (style unset, row 1 `cezanne`) sees the scene's `cezanne` picture: `painting(r)` = its url;
  - owner with own style `pop` sees the oldest `pop` picture; with a `scene_picture_choices` row sees the chosen `pop` picture;
  - viewer B linked to owner A, with own style `cubism`, sees A's recipe in `cubism`; with no choice rows sees A's chosen scene;
  - B's `recipe_picture_choices.scene_id` → B sees that scene, A still sees A's;
  - **gap**: B wants `modern`, scene has only `cezanne` and `baroque`, row 1 `baroque` → `baroque`; row 1 missing from the scene and A's own style `cezanne` → `cezanne`;
  - a scene with no picture is never the default (newest scene with zero pictures skipped);
  - a scene created by B is not A's default;
  - `painting_over_photo`: A's row true → B (no row) gets true; B's row false → B gets false;
  - unlinked C: `painting(r)` is null and `my_picture_view` raises or returns null; C cannot select A's `recipe_scenes`;
  - `authenticated` cannot insert into `recipe_scenes`, `scene_pictures`, `picture_jobs`;
  - B can insert/update own `recipe_picture_choices` for A's recipe, not for C's recipe, and not a row with `user_id` = A;
  - deleting the A–B `account_links` row removes B's choice rows for A's recipes and keeps the scenes;
  - `get_shared_recipe(token)` returns A's view (`sketch_url` = A's painting, `cover_shows_dish` false when A's `painting_over_photo` is true);
  - `pictures_in_use` lists A's scene and B's chosen scene; not executable by `authenticated`.

- [ ] **Step 2: Run** `npx supabase test db` (needs Docker; see CLAUDE.md for `supabase start -x …` in a container). Expected: FAIL (relations missing).

- [ ] **Step 3: Write the migration** with the interfaces and rules above. RLS: select on `recipe_scenes` / `scene_pictures` / `picture_jobs` for `authenticated` when `exists (select 1 from public.recipes r where r.id = …)` (recipes' own RLS widens to linked accounts); no write policies. Choice tables: select/insert/update/delete `using (user_id = auth.uid())`, insert/update `with check (user_id = auth.uid() and exists (select 1 from public.recipes r where r.id = recipe_id))` (for `scene_picture_choices` through the scene's recipe).

- [ ] **Step 4: Update** `AiTask`, `AI_TASK_IDS` (both files), the list in `tests/unit/everyTaskModel.test.ts`, `EXPECTED_SCHEMA`.

- [ ] **Step 5: Run** `npx supabase test db && npx vitest run tests/unit api/_lib/systemCheck.test.ts`. Expected: PASS.

- [ ] **Step 6: Commit** `git commit -m "Pictures: scenes, pictures and each person's choices, decided in one SQL function"`.

---

### Task 3: Today's drawings become earlier scenes (migration 0093, part 2)

**Files:**
- Modify: `supabase/migrations/0093_picture_scenes.sql` (append)
- Modify: `supabase/tests/picture_scenes.test.sql` (append)

**Interfaces:**
- Produces: `public.scenes_from_drawings() returns integer` (number of legacy scenes made; `service_role` only), run once at the end of 0093.

Behaviour: for each recipe, every distinct url among its `recipe_images` rows with `source = 'sketch'` and its `recipes.sketch_url` becomes one `recipe_scenes` row (`kind 'legacy'`, `title_en 'Earlier picture'`, `title_de 'Früheres Bild'`, `scene ''`, `created_by null`, `created_at` the gallery row's `created_at`, and for the url equal to `sketch_url` the newest of the recipe's legacy scenes, so it is the default) with one `scene_pictures` row (`style` from the file name: the text between the recipe id and the last `-<8 hex>`, `'marker'` when none; `url`, `storage_path`). Then the `recipe_images` sketch rows are deleted (the files stay). Where `recipes.image_url` is one of those drawing urls: the owner gets `recipe_picture_choices(painting_over_photo = true)`, and `image_url` becomes the recipe's first remaining `recipe_images` url by `sort_order` (null if none). Idempotent: a url that already has a `scene_pictures` row is skipped.

- [ ] **Step 1: Write the failing pgTAP cases**: seed a recipe with two sketch gallery rows (`…-marker-aaaaaaaa.png`, `…-cezanne-bbbbbbbb.png`), `sketch_url` = the cézanne one, one photo row, `image_url` = the cézanne drawing; call `scenes_from_drawings()`; assert two legacy scenes, styles `marker` and `cezanne`, no `recipe_images` row with `source = 'sketch'`, `image_url` = the photo, owner's `painting_over_photo` true, `painting(r)` as the owner = the cézanne url; a second call returns 0.

- [ ] **Step 2: Run** `npx supabase test db`. Expected: FAIL (function missing).

- [ ] **Step 3: Implement** `scenes_from_drawings()` and its call.

- [ ] **Step 4: Run** `npx supabase test db`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: every drawing made so far becomes an earlier scene"`.

---

### Task 4: Writing a scene and a Surprise me picture

**Files:**
- Create: `api/_lib/scenes.ts`, `api/_lib/scenes.test.ts`
- Modify: `api/_lib/prompts.ts` (`scenePrompt`, `surprisePrompt`), `api/_lib/responseSchemas.ts` (`sceneResponseSchema`, `surpriseResponseSchema`), `api/_lib/schemas.ts` (`sceneResultSchema`, `surpriseResultSchema`), `api/_lib/promptCatalog.ts`, `src/lib/promptLabels.ts`, `src/i18n/de/admin.ts`

**Interfaces:**
- Consumes: `generateJson` (task via `modelFor(settings, 'scene' | 'surprise')`, `thinking: thinkingFor(task)`).
- Produces:
  - `DIRECTIONS: { viewpoint: readonly string[]; moment: readonly string[]; place: readonly string[] }` (at least 6 / 6 / 8 entries; place entries are kitchen-plausible and the prompt tells the model to pick one that suits the dish)
  - `pickDirection(seed: string, avoid?: string | null): string` — `"<viewpoint>; <moment>; <place>"`, never equal to `avoid`
  - `writeScene(supabase, input: { recipeId: string; title: string; dishLook: string; ingredients: string[] | null; avoid?: string | null; userId: string | null }): Promise<{ scene: string; title_en: string; title_de: string; direction: string }>` — logged as endpoint `scene`
  - `writeSurprise(supabase, input: { recipeId: string; title: string; dishLook: string; direction: string; userId: string | null }): Promise<string>` — the picture text, without the tail; logged as endpoint `surprise`
  - Zod: `scene` 1–600 chars, titles 1–60 chars each, one line; surprise text 1–1200 chars.

- [ ] **Step 1: Write the failing tests** (`api/_lib/scenes.test.ts`, `generateJson` mocked as in `api/tag.test.ts`): `pickDirection('x')` is stable and three-part; `pickDirection('x', pickDirection('x'))` differs; `writeScene` sends the title, `dish_look`, ingredients and the direction, asks with task `scene`, returns the parsed answer; an answer with a two-line title is refused by Zod; `writeSurprise` uses task `surprise`; `promptCatalog()` lists `scene` and `surprise` with labels (extend `tests/unit/promptCatalog.test.ts` only if its existing loop does not already fail on a missing label).

- [ ] **Step 2: Run** `npx vitest run api/_lib/scenes.test.ts tests/unit/promptCatalog.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** `scenePrompt` asks for two to four English sentences (what is seen, from where, where, what lies beside it), keeping the dish recognisable and the place plausible for it, plus a short title in English and German ("Fresh from the oven on the windowsill" / „Frisch aus dem Ofen auf der Fensterbank“), from the given direction. `surprisePrompt` asks for one free, imaginative picture of the dish (any medium, any world), recognisable, from the direction, no artist names, no text in the picture.

- [ ] **Step 4: Run** the tests again and `npm run build`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: a scene and a Surprise me idea are written by calls of their own"`.

---

### Task 5: Painting a picture now

**Files:**
- Create: `api/_lib/painting.ts`, `api/_lib/painting.test.ts`
- Modify: `api/_lib/sketch.ts` (keep `readSketchModel`, `readSketchStyle`, `saveSketchModel`, `saveSketchStyle`, `coverShowsDish`, `keepCoverInGallery`, `pictureFromAnswer`, `SketchError`; remove `drawDish`, `storeDrawing`, `restyleCandidates`, `illustrateRecipe`), `api/tag.ts` and `api/_lib/shortcutImport.ts` (call `firstScene` where they called `illustrateRecipe`), `api/_lib/sketch.test.ts`

**Interfaces:**
- Consumes: Task 1 `picturePrompt`, `variantFor`, `surpriseTail`; Task 4 `writeScene`, `writeSurprise`.
- Produces:
  - `type SceneRow = { id: string; recipe_id: string; scene: string; direction: string | null; kind: 'scene' | 'legacy' }`
  - `type ScenePicture = { id: string; scene_id: string; style: string; variant: string | null; url: string; storage_path: string; prompt: string; created_at: string; created_by: string | null }`
  - `promptFor(supabase, scene: SceneRow, style: PictureStyleId, variant?: string | null, userId?: string | null): Promise<{ prompt: string; variant: string | null }>` — for `surprise` calls `writeSurprise` and appends `surpriseTail()`; for a legacy scene the scene text is `legacySetting(recipe_id)`.
  - `paintNow(supabase, input: { scene: SceneRow; style: PictureStyleId; variant?: string | null; model: string; userId: string | null; client?: GoogleGenAI }): Promise<ScenePicture>` — `generateContent` with `responseModalities: ['IMAGE']`, `imageConfig { aspectRatio: '4:3', imageSize: '1K' }`, under `callWithRetry` (120 s), then `storePicture`; one `gemini_logs` row, endpoint `sketch`.
  - `storePicture(supabase, input: { scene: SceneRow; style: string; variant: string | null; prompt: string; picture: { bytes: Uint8Array; mimeType: string }; userId: string | null; chooseFor?: string | null; pick?: boolean }): Promise<ScenePicture>` — uploads `sketches/<recipe>-<style>-<8 hex>.<ext>`, inserts the row; when `chooseFor` is set and this is the scene's first picture, upserts that person's `recipe_picture_choices.scene_id`; when `pick` is set, upserts their `scene_picture_choices` for this style.
  - `firstScene(supabase, recipeId: string, options?: { model?: string | null; client?: GoogleGenAI }): Promise<{ outcome: 'painted' | 'off' | 'missing' | 'has-scene' | 'no-look' | 'cover-shows-dish' | 'failed'; error?: string }>` — never throws; the cover check of today's `illustrateRecipe` unchanged; writes a scene, paints the owner's own style now (`chooseFor` null: the default rule shows it), queues the other six (Task 6's `queueStyles`, imported lazily so Task 5 can land first with a stub that does nothing).

- [ ] **Step 1: Write the failing tests** (fake `GoogleGenAI` and in-memory Supabase as in `api/_lib/sketch.test.ts`): `paintNow` stores one file named `sketches/<recipe>-pop-<hex>.png`, one `scene_pictures` row with the variant and prompt, one log row; `storePicture` with `chooseFor` on a scene's first picture writes that person's scene choice and on its second does not; with `pick` writes `scene_picture_choices`; `promptFor` on a legacy scene contains `legacySetting(recipeId)`; on `surprise` it ends with `Landscape, 4:3.`; `firstScene` returns `off` without a model, `no-look` without `dish_look`, `has-scene` when a `kind 'scene'` exists, and `failed` (no throw) when the image call fails, leaving no scene without pictures behind (the scene row is deleted again).

- [ ] **Step 2: Run** `npx vitest run api/_lib/painting.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement**; move the tests of removed `sketch.ts` functions to `painting.test.ts` or delete them with the functions. Until Tasks 7 and 12 replace them, point `api/account.ts`'s `draw` route and `sketchesRoute` at `firstScene`, and remove `restyleRoute` with `api/accountRestyle.test.ts` (it needs `restyleCandidates`; every style is painted now).

- [ ] **Step 4: Run** `npx vitest run api && npm run build`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: paint one style of a scene now and store it"`.

---

### Task 6: The other styles through Batch mode

**Files:**
- Create: `api/_lib/pictureBatch.ts`, `api/_lib/pictureBatch.test.ts`
- Modify: `api/_lib/painting.ts` (use the real `queueStyles`), `api/account.ts` (scheduled collection), `vercel.json` (daily schedule)

**Interfaces:**
- Produces:
  - `queueStyles(supabase, input: { scene: SceneRow; styles: PictureStyleId[]; model: string; userId: string | null; client?: GoogleGenAI }): Promise<{ batchName: string | null; queued: number }>` — inserts one `picture_jobs` row per style (prompt from `promptFor`), adds every `failed` job with `tries < 3`, sends them all as one `client.batches.create({ model, src: InlinedRequest[], config: { displayName: 'pictures-<iso time>' } })` with `metadata: { job_id }` per request and the image config of `paintNow`; stores `batch_name`, increments `tries`. If `create` is refused, every job of that call gets `status 'failed'` with the message and the function returns `{ batchName: null, queued: 0 }` without throwing.
  - `collectBatches(supabase, input: { recipeId?: string; client?: GoogleGenAI }): Promise<{ done: number; failed: number; waiting: number }>` — for each distinct `batch_name` of `waiting` jobs (only that recipe's when given): `client.batches.get({ name })`; on `JOB_STATE_SUCCEEDED` each `inlinedResponses[i]` is matched by `metadata.job_id`, stored with `storePicture` (`chooseFor` = the job's `choose_for`), the job set `done`; a response with `error` or no picture marks its job `failed`; on `JOB_STATE_FAILED`, `JOB_STATE_CANCELLED` or `JOB_STATE_EXPIRED` every job of the batch is `failed`; running states leave them waiting. One `gemini_logs` row per stored or failed picture, endpoint `sketch-batch`.
  - `GET /api/account?tab=collect-pictures` with `Authorization: Bearer <CRON_SECRET>` → `collectBatches` over everything, `{ done, failed, waiting }`; any other caller 401. Handled before the admin GET routes.
  - `vercel.json`: one daily call of that path. Before writing it, load the `vercel:vercel-schedules` skill for the current key (`schedules`, or the legacy `crons`) and the Hobby plan's limits; `CRON_SECRET` must be set in Vercel (Rollout step).

- [ ] **Step 1: Write the failing tests** with a fake client whose `batches.create` records its input and `batches.get` returns a chosen state: six styles queue six jobs in one `create` with distinct `job_id`s; a failed job with `tries 1` is sent again, with `tries 3` is not; `create` throwing marks the jobs failed and returns `queued: 0`; a succeeded batch with one picture and one `error` stores one `scene_pictures` row and fails one job; `JOB_STATE_EXPIRED` fails all; a running batch leaves all waiting; `recipeId` limits which batches are read; the scheduled route answers 401 without the secret and 200 with it.

- [ ] **Step 2: Run** `npx vitest run api/_lib/pictureBatch.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run** `npx vitest run api && npm run build`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: the other styles go through Batch mode and are collected later"`.

---

### Task 7: The person's actions on the server

**Files:**
- Create: `api/_lib/pictureActions.ts`, `api/accountPictures.test.ts`
- Modify: `api/account.ts` (routes), `api/_lib/schemas.ts`, `shared/serverMessagesDe.ts` (German for each new message)

**Interfaces:**
- Consumes: Tasks 4–6, `userCanReadRecipe`, `userOwnsRecipe`, `checkRateLimit`, `removeUnusedFiles` (Task 8 widens what it knows).
- Produces (each answers `{ view }` = `my_picture_view` for the caller, unless stated; every action checks `userCanReadRecipe`, so a connected account may act; 401/403/409/429 as today's `draw`):
  - `POST ?action=new-scene { recipeId }` — one unit; writes a scene (`avoid` = the direction of the scene the caller sees), paints the caller's `wanted_style` now with `chooseFor` = caller, queues the rest. Also serves Create a picture (a recipe with no scene). 422 without `dish_look`, 502 "The picture could not be created. The recipe stays as it was." when the first picture fails (the empty scene is deleted).
  - `POST ?action=repaint { recipeId, sceneId, style, variant? }` — one unit; `variant` must belong to `style`; paints now with `pick` for the caller.
  - `POST ?action=use-scene { recipeId, sceneId }` — the scene must belong to the recipe and have a picture; if it lacks styles, one unit: paints the caller's `wanted_style` now (if missing) and queues the rest; then sets the caller's scene choice, so the caller sees it in their own style at once and others' gaps follow the gap rule. No unit and no AI when nothing is missing.
  - `POST ?action=delete-pictures { recipeId, sceneId, pictureId? }` — owner only; 409 `Someone else shows this.` when `pictures_in_use` contains it, or `This is what you see. Choose another one first.` when it is the owner's own; deletes the picture or the whole scene, then the files through `removeUnusedFiles`.
  - `POST ?action=collect-pictures { recipeId }` — any reader; `collectBatches({ recipeId })`; for the admin without `recipeId`, everything.
  - `POST ?action=draw` — kept for a browser on the previous build: runs `new-scene` and also answers `{ sketch_url, image_url }`.
  - Zod: `newSceneSchema`, `repaintSchema`, `useSceneSchema`, `deletePicturesSchema`, `collectPicturesSchema` (uuids; `style` must be a `PictureStyleId`).

- [ ] **Step 1: Write the failing tests** (`api/accountPictures.test.ts`, mocks as in `api/accountDraw.test.ts`): a linked reader may `new-scene` (200, one `checkRateLimit`), an unrelated user gets 403; drawing off → 409; allowance used up → 429 and no AI call; `repaint` with `variant: 'sculpture'` on `baroque` → 400; `use-scene` on a complete scene makes no AI call and takes no unit; on an incomplete one takes one unit and queues the missing styles; `delete-pictures` by a non-owner → 403, on a picture a connected account shows → 409 `Someone else shows this.` with nothing removed, on an unseen one → files removed via `removeUnusedFiles`; `draw` answers `sketch_url`.

- [ ] **Step 2: Run** `npx vitest run api/accountPictures.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement**; every route function is `return await`ed inside the handler's `try` (CLAUDE.md, restyle bullet).

- [ ] **Step 4: Run** `npx vitest run api tests/unit && npm run build`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: new scene, repaint, choose a scene and delete, for everyone who sees the recipe"`.

---

### Task 8: Files and copies know about scenes

**Files:**
- Create: `api/_lib/pictureCopies.ts`, `api/_lib/pictureCopies.test.ts`
- Modify: `api/_lib/recipeFiles.ts`, `api/_lib/recipeFiles.test.ts`, `api/account.ts` (`photosOnlyTheyUse`), `api/accountDelete.test.ts`, `api/share.ts`, `api/_lib/collectionShare.ts`, `api/_lib/collectionShare.test.ts`, `api/share.test.ts`

**Interfaces:**
- Produces:
  - `copyPictures(supabase, input: { fromRecipeId: string; toRecipeId: string; ownerOfCopy: string; originalOwner: string }): Promise<void>` — copies every scene (same texts, `kind`, `created_at`, `created_by` null) and picture (same `url` and `storage_path`: one file), then the original owner's `recipe_picture_choices` (scene mapped, `painting_over_photo`, not `style`) and `scene_picture_choices` (mapped) as the copy owner's; waiting jobs are not copied. Never throws (a failure is logged to Sentry; the copy keeps its text).
  - `filesOfRecipe()` adds every `scene_pictures.storage_path` (or our url) of the recipe's scenes; `filesStillUsed()` keeps a path any other `scene_pictures` row names; `photosOnlyTheyUse()` adds pictures of the user's recipes' scenes unless another user's recipe's scene names the same file.

- [ ] **Step 1: Write the failing tests**: deleting a recipe removes its scene picture files unless a copy's scene names the same file; deleting an account keeps a picture a copy still shows; `copyPictures` copies two scenes and three pictures with the same urls and maps the owner's choices; accepting a recipe share and a collection share each call it once per copy.

- [ ] **Step 2: Run** `npx vitest run api/_lib/recipeFiles.test.ts api/_lib/pictureCopies.test.ts api/_lib/collectionShare.test.ts api/share.test.ts api/accountDelete.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement**; `copyOfRecipe()` keeps copying `sketch_url` (the fallback for browsers on an older build).

- [ ] **Step 4: Run** the same command. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: deleting and sharing a recipe take its scenes along"`.

---

### Task 9: Every surface shows the viewer's picture

**Files:**
- Modify: `shared/recipePicture.ts`, `tests/unit/recipePicture.test.ts`, `src/types.ts` (`Recipe.painting?: string | null; painting_over_photo?: boolean | null`), `src/store/recipeStore.ts` (`RECIPE_SELECT = '*, painting, painting_over_photo'` for every `recipes` select of whole rows), `src/lib/pickerRecipes.ts` (`PICKER_COLUMNS` += `painting, painting_over_photo`), `src/hooks/useCollections.ts`, `api/account.ts` (admin `recipeId` view selects `*, painting, painting_over_photo`), `tests/e2e/support/mockBackend.ts` (tolerates the two names in `select`)

**Interfaces:**
- Produces: `PictureFields` gains `painting?: string | null` and `painting_over_photo?: boolean | null`. Rule of `recipePicture()`: painting = `painting` when the key is present, else `sketch_url`; if `painting_over_photo === true` and painting → painting; else today's rule with that painting.

- [ ] **Step 1: Write the failing tests** in `tests/unit/recipePicture.test.ts`: a photo with `painting_over_photo: true` and a painting shows the painting; with `painting: null` present and a stale `sketch_url` shows the photo or nothing, not the stale drawing; without the `painting` key falls back to `sketch_url` (an older row).

- [ ] **Step 2: Run** `npx vitest run tests/unit/recipePicture.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement**, and add the two names to every select listed above. In the store, a realtime `postgres_changes` row has no computed fields: merge it without overwriting `painting` / `painting_over_photo`.

- [ ] **Step 4: Run** `npx vitest run && npm run build && npx playwright test tests/e2e/recipeCards.spec.ts tests/e2e/planPicker.spec.ts tests/e2e/collections.spec.ts --trace off`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: every list shows the picture in the viewer's style"`.

---

### Task 10: The collage, the overview and the label in the recipe

**Files:**
- Create: `src/hooks/usePictureView.ts`, `src/components/pictures/PictureCollageTile.tsx`, `src/components/pictures/PictureOverview.tsx`, `src/components/pictures/StyleRow.tsx`, `src/components/pictures/OtherScenes.tsx`, `src/components/pictures/StyleLabel.tsx`, `src/lib/pictureStyles.ts` (labels through `msg()`, `styleLabel(id)`, `variantLabel(id)`), `src/i18n/de/pictures.ts`, `tests/e2e/pictureStyles.spec.ts`
- Modify: `src/components/RecipeGallery.tsx` (drops `sketchUrl` and sketch handling; ends with the collage tile when the recipe has a scene, and the existing "Creating the picture…" tile while one is painted), `src/components/PhotoViewer.tsx` (no sketch case), `src/components/RecipeDetail.tsx` (⋯ Create a picture only while no scene exists, also on a connected account's recipe; New picture moves into the overview; the label on the hero; the overview nested in the recipe's dialog), `src/components/recipe/RecipeParts.tsx` (`RecipeHero` takes an optional label), `tests/e2e/sketches.spec.ts`, `tests/e2e/photoGallery.spec.ts`
- Delete: `src/lib/pictureAfterDelete.ts`, `src/lib/pictureAfterDelete.test.ts`

**Interfaces:**
- Consumes: Task 2 `my_picture_view`, the tables (browser reads under RLS), Task 7 routes.
- Produces:
  - `usePictureView(recipeId: string, enabled: boolean): { view: PictureView | null; scenes: SceneWithPictures[]; waiting: { scene_id: string; style: string }[]; busy: 'new-scene' | 'repaint' | 'use-scene' | null; error: string | null; newScene(): Promise<void>; repaint(sceneId: string, style: PictureStyleId, variant?: string): Promise<void>; useScene(sceneId: string): Promise<void>; useStyleHere(style: PictureStyleId): Promise<void>; backToMyStyle(): Promise<void>; showPicture(sceneId: string, style: string, pictureId: string): Promise<void>; setPaintingOverPhoto(value: boolean | null): Promise<void>; deletePicture(sceneId: string, pictureId?: string): Promise<void>; refresh(): Promise<void> }` — a running action makes every other a no-op until it settles; opening with waiting jobs calls `collect-pictures` once; after each action the recipe's `painting` / `painting_over_photo` in the store are refreshed (`updateRecipe` local merge only).
  - `PictureView` = the jsonb of Task 2 as a TypeScript type in `src/types.ts`.

What the person sees (copy, English keys; German in `src/i18n/de/pictures.ts`):
- Collage tile: up to four styles of the scene seen, the scene's title under it, "Pictures in every style" as its label.
- Overview (a `Sheet`, nested): title "<Recipe> in every style"; a grid of the seven styles, the one seen marked, a style still painted shows "Being painted…", a style with more than one picture in this scene a count badge; "Scene: <title>"; buttons **Use for this recipe** (on a style that is not the one seen), **Back to my style** (when `recipe_style` is set), **New scene**, small **Repaint only this picture** (Pop Art and Modern: "Repaint as:" with the variant chips); a line "Differs from your style (<label>)" when `recipe_style` differs from `own_style`; under the picture "<Style> · <Variant>" for Pop Art and Modern; tapping a style with a count opens `StyleRow`: "<Style> · <n> pictures in this scene", the pictures as a row, the shown one ticked, **Show this one**; **Other scenes** (`OtherScenes`): every other scene, newest first, its collage and title, "by <name>" when made by someone else, tapping it calls `useScene`; for the owner, **Delete** on a scene or picture nobody sees (the 409 message shown in the sheet otherwise); for a recipe with a photo, **Show the painting instead of the photo** / **Show the photo** (`setPaintingOverPhoto`).
- Label on the recipe's picture when `recipe_style` is set and differs: "<Style> · this recipe only" / „<Stil> · nur hier“; tapping it opens the overview.
- Costs: buttons that paint say nothing about money; a 429 shows the allowance message in the sheet.

- [ ] **Step 1: Write the failing e2e spec** `tests/e2e/pictureStyles.spec.ts` against `installMockBackend` extended with `recipe_scenes`, `scene_pictures`, `picture_jobs`, the two choice tables, `my_picture_view` and the Task 7 routes: the gallery shows one collage tile, not one tile per style; the overview marks the own style, shows "Being painted…" for a waiting style; **Use for this recipe** shows the label "Baroque · this recipe only" on the recipe and **Back to my style** removes it; a style with three pictures shows the count and **Show this one** ticks another; **New scene** tapped twice quickly sends one request; the scene list shows "by Charlotte" for a scene another account made; a connected account's recipe offers **New scene**; the owner's **Delete** on a picture another account shows shows "Someone else shows this." and the picture stays; at 360 px the overview has no sideways scroll; German labels "Barock · nur hier", "Neue Szene".

- [ ] **Step 2: Run** `npx playwright test tests/e2e/pictureStyles.spec.ts --trace off`. Expected: FAIL.

- [ ] **Step 3: Implement**; update `sketches.spec.ts` and `photoGallery.spec.ts` to the collage (drawings are no longer gallery tiles).

- [ ] **Step 4: Run** `npx vitest run src && npx playwright test tests/e2e/pictureStyles.spec.ts tests/e2e/sketches.spec.ts tests/e2e/photoGallery.spec.ts --trace off && npm run build`. Expected: PASS; `src/i18n/i18n.test.ts` passes (every new text has German).

- [ ] **Step 5: Commit** `git commit -m "Pictures: one collage in the gallery, every style and scene in an overview"`.

---

### Task 11: Your style in Settings

**Files:**
- Create: `src/components/SettingsPicturesStyle.tsx`, `src/hooks/usePictureStyle.ts`
- Modify: `src/components/SettingsPanel.tsx` (General tab, under the temperature unit), `src/hooks/useSettings.ts` (reads and saves `sketch_style` on the person's own row with the temperature unit), `src/store/recipeStore.ts` and `src/lib/tags.ts` (a filter `OTHER_STYLE` like `NEW_FROM_IPHONE`, by ids), `src/i18n/de/settings.ts`, `tests/e2e/pictureStyles.spec.ts`, `src/hooks/useSettings.test.ts`

**Interfaces:**
- Produces:
  - `usePictureStyle(userId: string | null): { own: PictureStyleId; adminDefault: PictureStyleId; otherStyleRecipeIds: string[]; setOwn(style: PictureStyleId | null): Promise<void>; useMineEverywhere(): Promise<void> }` — `otherStyleRecipeIds` from the person's `recipe_picture_choices` with a `style` other than `own`; `useMineEverywhere` sets `style = null` on those rows (asks for the rows back).
  - `OTHER_STYLE` filter constant in `src/store/recipeStore.ts`, applied with `.in('id', otherStyleIds)` from a new store field `otherStyleIds: string[]` that `usePictureStyle` keeps equal to `otherStyleRecipeIds`; it never shows as a chip in the filter sheet, only through **Show**.

Copy: "Style of your pictures" / „Stil deiner Bilder“, one chip per style (epoch labels), "Until you choose: <admin default label>" when unset; "<n> recipes show another style" / „<n> Rezepte zeigen einen anderen Stil“ (`tn()`), **Show** / „Anzeigen“ (closes Settings, filters the list), **Use my style everywhere** / „Überall meinen Stil“. Saved with Settings' Save button like the temperature unit.

- [ ] **Step 1: Write the failing tests**: `useSettings.test.ts` — saving writes `{ user_id, temperature_unit, sketch_style }` to the own row; e2e — choosing Cubism and saving changes the vault card's picture to the Cubism one with no request to `/api/`; with two recipes set to another style the line reads "2 recipes show another style", **Show** filters the list to those two, **Use my style everywhere** clears both labels.

- [ ] **Step 2: Run** `npx vitest run src/hooks/useSettings.test.ts && npx playwright test tests/e2e/pictureStyles.spec.ts --trace off`. Expected: FAIL.

- [ ] **Step 3: Implement**; after saving a new style, refetch the recipe list quietly (`fetchRecipes(…, { quiet: true })`) so every card's `painting` follows.

- [ ] **Step 4: Run** the same command and `npm run build`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: each person chooses their style in Settings"`.

---

### Task 12: The admin's card, recipe view and prompts

**Files:**
- Modify: `src/components/SketchBackfill.tsx`, `api/account.ts` (`sketchesRoute`), `src/components/AdminRecipeView.tsx`, `src/hooks/useSketchStyle.ts`, `api/_lib/promptCatalog.ts`, `src/i18n/de/admin.ts`, `api/accountSketchStyle.test.ts`, `tests/e2e/sketches.spec.ts`, `tests/e2e/adminRecipes.spec.ts`, `tests/e2e/adminPrompts.spec.ts`

**Interfaces:**
- Produces:
  - `GET ?tab=sketches` → `{ model, style, candidates, missing, waiting, failed }`: `candidates` = recipes whose owner's view shows a painting (`painting_over_photo` true, or no photo of the dish) and that have no `kind 'scene'` scene (the 27 on 2026-12-13); `missing` = scenes someone sees (`pictures_in_use`) that lack one of the seven styles with no waiting job for it (a style added later, a picture failed three times); `waiting` / `failed` = `picture_jobs` counts. Opening the card also calls `collect-pictures` once, so finished batches arrive when the admin looks.
  - `POST ?action=sketches { limit (default 5, max 10), skip }` → for each candidate: `writeScene`, then `queueStyles` for **all seven** styles (nothing painted at once); then the `missing` styles are queued; answers `{ results, remaining }`. No allowance.
  - `POST ?action=sketch-style` keeps setting row 1's style, now offered as "Default style for everyone who has not chosen"; `marker` refused (400).
  - The card: model choice (unchanged), default style (seven chips), counts ("27 recipes without a scene · 0 pictures waiting · 0 failed"), **Paint scenes in every style (batch)** (loops like today's backfill), **Collect finished pictures** (`collect-pictures` without a recipe). "Paint again in this style" is gone.
  - Admin → Recipes: per recipe its scenes (title, direction, full scene text) and per picture its style, variant and **Copy prompt** (the stored `prompt`); replaces **Copy drawing prompt**.
  - Admin → Prompts: "Picture: <style>" per style (and per variant) from `picturePrompt` with «…» in scene, dish and beside slots; "Scene" and "Surprise me" from Task 4.

- [ ] **Step 1: Write the failing tests**: `accountSketchStyle.test.ts` — `marker` → 400, `cubism` → 200; a new `api/accountSketches.test.ts` case — backfill queues seven jobs per candidate in one batch and paints nothing at once, and a seen scene lacking `surprise` counts in `missing` and is queued; e2e — the card shows the three counts and no "Paint again in this style"; the admin recipe view copies a picture's stored prompt; Admin → Prompts lists "Scene" and a Pop Art screen print prompt.

- [ ] **Step 2: Run** `npx vitest run api/accountSketchStyle.test.ts api/accountSketches.test.ts && npx playwright test tests/e2e/sketches.spec.ts tests/e2e/adminRecipes.spec.ts tests/e2e/adminPrompts.spec.ts --trace off`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run** the same command and `npm run build`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Pictures: the admin paints every scene through a batch and sees each prompt"`.

---

### Task 13: Release note, CLAUDE.md, full run

**Files:**
- Modify: `src/lib/changelog.ts`, `src/i18n/de/changelog.ts` (or wherever release notes are translated), `CLAUDE.md`

- [ ] **Step 1: Write the release note** (newest entry; `id` one more than the previous, `date` today), people's parts only, epochs only: each person chooses a style for their painted pictures in Settings (Baroque, Impressionism, Post-Impressionism, Cubism, Pop Art, Modern, Surprise me); a recipe can show another style just for you; New scene paints the dish from another angle and keeps the earlier ones; every picture is kept and can be shown again. German with "du". No painter names; nothing about the admin card or batches.

- [ ] **Step 2: Update CLAUDE.md**: replace the "Drawings of dishes" / "The style of pictures" parts with scenes, styles, choices, `picture_view` as the one place of the rules, the computed fields (and that a select of whole recipe rows must name them), Batch mode and collection (`CRON_SECRET`), the routes of Task 7, files and copies; list the new tests; component entries for the pictures folder and Settings; mark `recipes.sketch_url` as no longer written (kept for browsers on an older build and as a fallback).

- [ ] **Step 3: Run everything**: `npm run lint && npm run build && npm run test && npx supabase test db && npm run test:e2e -- --trace off`. Expected: all pass.

- [ ] **Step 4: Commit** `git commit -m "Pictures: release note and CLAUDE.md"`.

---

## Rollout (after the PR is merged, with the owner)

1. The migration job applies 0093; the System tab shows schema 0093.
2. `CRON_SECRET` set in Vercel (the owner, Project → Settings → Environment Variables), then a redeploy. The System tab's configuration lists it as set.
3. Once the new build is live: `select public.scenes_from_drawings();` once more in the SQL editor (as the service role or postgres). It is idempotent. A drawing the old server made between the migration and the deploy otherwise stays a gallery row with no scene, and nothing says so.
4. Check that the schedule reaches the handler with its query string: `vercel schedules invoke collect-pictures`, or its history (`vercel schedules executions list collect-pictures --since 7d`, or Project → Schedules), shows 200, not 401. A 401 means the secret or the query string did not arrive, and pictures are then collected only when an overview or the admin card is opened.
5. Admin → System → Pictures of dishes: **Paint scenes in every style (batch)** for the 27 recipes (about 3.20 dollars), then **Collect finished pictures** the next day if the daily call has not.
6. A first look together at the new pictures; style texts tuned in a follow-up if needed.
