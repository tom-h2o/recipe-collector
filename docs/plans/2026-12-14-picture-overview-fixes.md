# Picture overview fixes (PR 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework a recipe's picture overview ("Gemälde"), give every reader their own cover, never paint on a scene switch, make deletes undoable, rename Surprise me to Creative and always show the painting's style.

**Architecture:** One migration (0095) adds a per-person photo to `recipe_picture_choices`, teaches `picture_view()` about it and lets `picture_jobs` be `discarded`. The server's picture routes stop painting on a switch and refuse repaints that only duplicate a style. The browser gets a pure `coverChoice()` that decides what a "Use as cover" writes, and the overview is split into small blocks (style strip, variant row, this picture, scenes) around a preview-then-commit model.

**Tech Stack:** Vite + React 19 + Zustand, Supabase (Postgres, RLS, pgTAP), Vercel functions, Vitest, Playwright.

**Spec:** `docs/design/2026-12-14-picture-overview-fixes.md` (everything except "Admin card", which is PR #146).

## Global Constraints

- Branch `claude/picture-overview-fixes-179727185825772`, made from `claude/picture-admin-stats-1797270214` (PR #146), so 0095 follows 0094. If #146 merges first, merge master in; never rebase.
- No new `api/*.ts` file (11 of 12 used). Routes stay `POST /api/account?action=…`.
- Every user-visible English text has German in `src/i18n/de/*.ts` (server messages in `shared/serverMessagesDe.ts`), "du", never "Sie". English is the key; do not change existing English keys except those this plan renames or removes.
- The style id stays `surprise`; only its label becomes "Creative" / "Kreativ".
- No painter name in the release note.
- Browser writes ask for the row back (`.select()`), and an empty answer is a refusal.
- Buttons in the overview are at least 44 px high (`min-h-11`) and full rows on a phone.
- A failure in the overview is said in the overview (`role="alert"`), never only in a notification.
- Before the migration job runs, every read/write naming `photo_url` or `cover_photo` falls back (PGRST204 / 42703 naming the column).
- `EXPECTED_SCHEMA = '0095'`.
- Commits end with the two trailer lines (`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, `Claude-Session: https://claude.ai/code/session_01VZVEARXsuM4KZKSVh9AhBm`). No model ids anywhere in the repo.

## Review Focus

1. **Closing the overview inside the 5 s Undo window** deletes at once, exactly once; reopening shows the item gone. (Task 7, e2e "closing within 5 s".)
2. **The owner changes the cover**: a reader who never chose, or chose that very photo, sees the new one; a reader who chose another photo or the painting keeps it; a reader whose chosen photo is deleted falls back to whatever the owner shows, painting included. (Task 1 pgTAP 5, Task 3 `coverChoice` cases.)
3. **A Batch picture arriving after Paint now** is discarded: no upload, no `scene_pictures` row, not counted as arrived. A different variant of the same style is still stored. (Task 2.)
4. **Switching to any scene** sends one request for a double tap, paints nothing, and on an earlier scene queues nothing and takes no unit. (Tasks 2 and 7.)
5. **RLS refuses a `photo_url`** that is not a photo of that recipe (another recipe's photo, an outside address). (Task 1 pgTAP 3.)

---

### Task 1: Migration 0095 (own photo, discarded jobs)

**Files:**
- Create: `supabase/migrations/0095_picture_cover_photo.sql`
- Create: `supabase/tests/picture_cover_photo.test.sql`
- Modify: `api/_lib/systemCheck.ts` (`EXPECTED_SCHEMA = '0095'`)

**Interfaces:**
- Produces: `recipe_picture_choices.photo_url text` (null: no own photo); `picture_view()` answers two more keys, `photo_url` and `owner_painting_over_photo`; computed field `public.cover_photo(r public.recipes) returns text`; `picture_jobs.status` may be `'discarded'`.

- [ ] **Step 1: Write `supabase/tests/picture_cover_photo.test.sql`, `plan(8)`**, with an owner, a connected reader (accepted `account_links` row made as superuser, as in `picture_scenes.test.sql`), a recipe with two `recipe_images` rows (A = the cover `image_url`, B), one scene with a picture:
  1. `has_column('public','recipe_picture_choices','photo_url')`
  2. as the reader (`set local role authenticated` + jwt claims): `lives_ok` upsert of their choice with `photo_url = B`
  3. as the reader: `throws_ok` upsert with `photo_url = 'https://example.com/x.jpg'`, `'42501'`
  4. `picture_view(recipe, reader) ->> 'photo_url' = B`
  5. owner's row `painting_over_photo = true`, reader's `false` with `photo_url = B`; superuser deletes image B; `picture_view(recipe, reader)` gives `photo_url` null and `painting_over_photo` `true` (falls back to the owner)
  6. `picture_view(recipe, reader) ->> 'owner_painting_over_photo' = 'true'`
  7. `lives_ok` `update picture_jobs set status = 'discarded'` on a job (superuser)
  8. as the reader, `select public.cover_photo(r) from recipes r where id = …` equals the reader's photo (re-insert B first)

- [ ] **Step 2: Write the migration.**
  - `alter table recipe_picture_choices add column if not exists photo_url text check (photo_url is null or length(photo_url) <= 2048)`; comment: the reader's own cover photo, one of the recipe's `recipe_images.url`; null follows the owner's cover.
  - Recreate `recipe_picture_choices_insert` and `_update` exactly as in 0093 plus `and (recipe_picture_choices.photo_url is null or exists (select 1 from public.recipe_images i where i.recipe_id = recipe_picture_choices.recipe_id and i.url = recipe_picture_choices.photo_url))`.
  - Drop and re-add the status check as `check (status in ('waiting','done','failed','discarded'))` (find the constraint name with a `do` block over `pg_constraint` for `picture_jobs` whose definition mentions `status`).
  - `create or replace function picture_view(...)`: same body as 0093, plus `v_photo text`: `v_mine.photo_url` if it is still a `recipe_images.url` of the recipe, else null; when `v_mine.photo_url` is set but gone, the viewer's `painting_over_photo` is ignored (owner's applies). Return adds `'photo_url', v_photo, 'owner_painting_over_photo', v_owners.painting_over_photo`.
  - `create or replace function public.cover_photo(r public.recipes) returns text`, same shape and grants as `public.painting(r)` (SQL, stable, security definer, `set search_path = ''`, `picture_view(r.id, picture_viewer(r.id)) ->> 'photo_url'`).
  - `pictures_in_use()` and `get_shared_recipe()` unchanged (the public link shows the owner's view).

- [ ] **Step 3: Set `EXPECTED_SCHEMA = '0095'`; run `npx vitest run api/_lib/systemCheck.test.ts`** → PASS. (pgTAP runs only in the CI `rls` job: no Docker here. Read the SQL against 0093 once more instead.)

- [ ] **Step 4: Commit** `Pictures: each reader's own cover photo, and discarded batch jobs (0095)`.

---

### Task 2: Server rules: switching never paints, no duplicate repaints, late pictures discarded

**Files:**
- Modify: `api/_lib/pictureActions.ts` (`chooseScene`, `repaint`)
- Modify: `api/_lib/pictureBatch.ts` (`collectOne`, `JobRow`, the totals)
- Modify: `shared/serverMessagesDe.ts`
- Test: `api/accountPictures.test.ts`, `api/_lib/pictureBatch.test.ts`

**Interfaces:**
- Consumes: status `'discarded'` (Task 1).
- Produces: `PictureActionError(409, ONCE_PER_SCENE)` and `PictureActionError(422, EARLIER_SCENE)`, exported constants:
  - `ONCE_PER_SCENE = 'This style is painted once per scene. A new scene paints it again.'` → `'Dieser Stil wird pro Szene einmal gemalt. Eine neue Szene malt ihn neu.'`
  - `EARLIER_SCENE = 'An earlier picture cannot be painted in other styles. Make a new scene.'` → `'Ein früheres Bild kann nicht in anderen Stilen gemalt werden. Mach eine neue Szene.'`
- `collectOne` may return `'discarded'`.

- [ ] **Step 1: Failing tests in `api/accountPictures.test.ts`:**
  - `choosing a scene that lacks the wanted style paints nothing and shows a style it has` (no image call, 200, view's style is the scene's)
  - `choosing an earlier scene queues nothing and takes no unit`
  - `choosing a scene of today's kind that lacks styles queues them and takes one unit`
  - `choosing a scene still works with pictures off or the allowance used up, and queues nothing`
  - `repainting a style the scene has, without variants, is refused with 409 and ONCE_PER_SCENE`
  - `painting a style the scene lacks paints it and chooses it for the person`
  - `painting a missing Pop Art variant paints it; a variant already painted is refused with 409`
  - `New idea on Creative paints even when the scene has Creative pictures`
  - `an earlier scene refuses any painting with 422 and EARLIER_SCENE, before taking a unit`
- [ ] **Step 2: Failing tests in `api/_lib/pictureBatch.test.ts`:**
  - `a batch picture of a style painted meanwhile is discarded: no upload, job discarded, one log row, not counted as stored`
  - `a batch picture of another variant of that style is still stored`
  - `before 0095 (check refuses discarded) the job stays done and nothing is stored`
- [ ] **Step 3: Run** `npx vitest run api/accountPictures.test.ts api/_lib/pictureBatch.test.ts` → the new cases FAIL.
- [ ] **Step 4: Implement.**
  - `chooseScene`: never calls `paintNow`. For `scene.kind === 'legacy'` it only writes the choice. For `'scene'` with `stylesToQueue()` non-empty: queue only if a model is set, the recipe has a look and `mustTakeUnit(…, { paints: false })` allows; any of those refusing (409/422/429) skips the queue, never fails the switch.
  - `repaint`: after `sceneOf`, before `mustHaveModel`: legacy → 422 `EARLIER_SCENE`. `style === 'surprise'` → allowed. A style with variants: the variant asked (`input.variant ?? variantFor(style, scene.id)`) must have no picture in the scene (null-safe compare), else 409. Any other style: must have no picture in the scene, else 409.
  - `collectOne`: after the claim and before `storePicture`, look for a `scene_pictures` row with the job's scene, style and variant (`.is('variant', null)` when null). If one exists: update the job to `discarded` (a 23514 refusal leaves it `done`), log `sketch-batch` with `status: 'success'`, `output: 'Discarded: painted meanwhile'`, return `'discarded'`; the caller counts it in neither stored nor failed.
  - German for both messages in `shared/serverMessagesDe.ts`.
- [ ] **Step 5: Run** the two files plus `npx vitest run tests/unit/translateServerMessage.test.ts api/_lib/styleNeeds.test.ts` → PASS.
- [ ] **Step 6: Commit** `Pictures: switching never paints, a style is painted once per scene, late batch pictures discarded`.

---

### Task 3: Client data: the viewer's cover, coverChoice, hook actions

**Files:**
- Modify: `src/types.ts` (`PictureView` gains `photo_url: string | null`, `owner_painting_over_photo: boolean | null`; `Recipe` gains `cover_photo?: string | null`)
- Modify: `shared/paintingFields.ts` (`PAINTING_FIELDS = 'painting, painting_over_photo, cover_photo'`; `missingPaintingFields` also matches `cover_photo`)
- Modify: `shared/recipePicture.ts` (photo = `cover_photo?.trim() || image_url?.trim()`)
- Modify: `src/lib/pictureStyles.ts` (`recipeAsSeen` also sets `cover_photo: view.photo_url`)
- Modify: `src/store/recipeStore.ts` (`mergeRecipe` and `withoutViewerFields` carry `cover_photo`)
- Create: `src/lib/coverChoice.ts`, `src/lib/coverChoice.test.ts`
- Modify: `src/hooks/usePictureView.ts`, `src/hooks/usePictureView.test.ts`
- Test: `tests/unit/recipePicture.test.ts`, `tests/unit/paintingFields.test.ts`, `src/store/recipeStore.test.ts`

**Interfaces:**
- Produces (`src/lib/coverChoice.ts`):
  ```ts
  export type CoverTarget = { kind: 'photo'; url: string } | { kind: 'painting' };
  export interface CoverContext { isOwner: boolean; ownerCover: string | null; ownerShows: 'photo' | 'painting' | null }
  export interface CoverPatch { painting_over_photo: boolean | null; photo_url: string | null; recipeCover?: string }
  export function coverChoice(target: CoverTarget, context: CoverContext): CoverPatch;
  export function ownerShowsOf(recipe: Pick<Recipe, 'image_url' | 'cover_shows_dish'>, view: PictureView | null): 'photo' | 'painting' | null;
  ```
  `ownerShowsOf` = the kind `recipePicture()` gives for `{ image_url, cover_shows_dish, painting: view?.url, painting_over_photo: view?.owner_painting_over_photo }`.
- Produces (`usePictureView` state; `setPaintingOverPhoto`, `useStyleHere` and `showPicture` stay until Task 6 removes their last callers):
  - `chooseCover(patch: CoverPatch): Promise<boolean>` — upserts the person's `recipe_picture_choices` with `painting_over_photo` and `photo_url` (never `recipeCover`; the caller updates the recipe).
  - `useAsCover(input: { sceneId: string; style: string; pictureId: string; patch: CoverPatch }): Promise<boolean>` — one upsert of `recipe_picture_choices` (`scene_id`, `style`: null when equal to `view.own_style`, `painting_over_photo`, `photo_url`) and one of `scene_picture_choices` (`scene_id`, `style`, `picture_id`); then reads the view again and `mergeRecipe`s.
  - Both: one action at a time (`act`), retry once without `photo_url` when the column is missing, `false` plus `error` on refusal.
  - `repaint(style: string, variant?: string)` and `useScene(sceneId)` keep their names.

- [ ] **Step 1: Failing tests.**
  - `coverChoice.test.ts`, one test per rule:
    - owner, photo → `{ painting_over_photo: false, photo_url: null, recipeCover: url }`
    - owner, painting → `{ painting_over_photo: true, photo_url: null }`
    - reader, painting → `{ painting_over_photo: true, photo_url: null }` (kept when the owner changes)
    - reader, the owner's cover while the owner shows the photo → `{ painting_over_photo: null, photo_url: null }` (follows)
    - reader, the owner's cover while the owner shows the painting → `{ painting_over_photo: false, photo_url: null }`
    - reader, another photo → `{ painting_over_photo: false, photo_url: url }`
    - `ownerShowsOf`: painting when `owner_painting_over_photo` is true; photo when the cover shows the dish; null with neither
  - `recipePicture.test.ts`: `the reader's own photo (cover_photo) is shown in place of the owner's cover`
  - `paintingFields.test.ts`: `PAINTING_FIELDS names cover_photo, and the fallback drops it`
  - `usePictureView.test.ts`: `useAsCover writes the recipe style only when it differs from the person's own, and the picture choice`; `chooseCover retries without photo_url when the column is missing`; `a second action while one runs sends nothing`
  - `recipeStore.test.ts`: `mergeRecipe gives the list the viewer's cover photo`
- [ ] **Step 2: Run** those five files → FAIL.
- [ ] **Step 3: Implement** to the interfaces above. No component changes in this task.
- [ ] **Step 4: Run** the five files and `npm run build` → PASS.
- [ ] **Step 5: Commit** `Pictures: each reader's cover in the data, and what Use as cover writes`.

---

### Task 4: The cover in the recipe's photos

**Files:**
- Modify: `src/components/RecipeDetail.tsx` (`setCoverImage`, the gallery's `coverUrl`, `collage` props)
- Modify: `src/components/RecipeGallery.tsx`, `src/components/PhotoViewer.tsx`
- Modify: `src/components/pictures/PictureCollageTile.tsx`
- Modify: `src/i18n/de/pictures.ts`
- Modify: `tests/e2e/support/mockPictures.ts` (stores `photo_url` on choice upserts; answers `cover_photo`)
- Test: `tests/e2e/photoGallery.spec.ts`

**Interfaces:**
- Consumes: `coverChoice`, `ownerShowsOf`, `chooseCover` (Task 3).
- Produces: `PictureCollageTile` props `{ scene, shown?, first?, isCover: boolean, onOpen }`, label "Paintings" / "Gemälde", the "Cover" badge when `isCover`, no scene title. Gallery `coverUrl` = the shown photo's url, null while the painting is shown. `RecipeGallery`/`PhotoViewer` show **Use as cover** to every reader; `readOnly` hides only Add photo and Delete.

- [ ] **Step 1: Failing e2e in `photoGallery.spec.ts`:**
  - `the Cover badge sits on the Paintings tile while the painting is shown, and on the photo otherwise`
  - `Use as cover on a photo while the painting is shown switches the recipe to that photo`
  - `a connected account's recipe: Use as cover on another photo writes the reader's own choice, never the recipe`
  - update the existing collage case at line ~164 to "Paintings" with no scene title
- [ ] **Step 2: Run** `npx playwright test tests/e2e/photoGallery.spec.ts --trace off` → FAIL.
- [ ] **Step 3: Implement.** `setCoverImage(url)`: owner → `onUpdateRecipe(id, { image_url: url, cover_shows_dish: true })` then `chooseCover(coverChoice(...))`; reader → `chooseCover` only. Strings: `'Paintings': 'Gemälde'`; remove `'Pictures in every style'`.
- [ ] **Step 4: Run** the spec and `npx vitest run src/i18n` → PASS.
- [ ] **Step 5: Commit** `Pictures: the Cover badge marks what the recipe shows, and readers choose their own`.

---

### Task 5: Creative, the style on the painting, the Settings line

**Files:**
- Modify (label "Surprise me" → "Creative"): `src/lib/pictureStyles.ts:21`, `shared/sketchPrompt.ts:169` and the thrown text at `:246`, `src/lib/usageLabels.ts:22`, `src/lib/constants.ts:178-179`, `src/lib/promptLabels.ts:83-84`; German `'Creative': 'Kreativ'` in `src/i18n/de/pictures.ts:10`, `admin.ts:768-769,819`, `vault.ts:216-218` (keys renamed, old ones removed). The release-note entry at `changelog.ts:39` and its German stay as history.
- Modify: `src/components/pictures/StyleLabel.tsx`, `src/components/RecipeDetail.tsx` (~700)
- Modify: `src/components/SettingsPicturesStyle.tsx` (a small art lexicon: rows instead of chips)
- Modify: `src/lib/pictureStyles.ts` (`styleEntry`), `src/lib/pictureStyles.test.ts`
- Test: `tests/unit/sketchPrompt.test.ts`, `api/_lib/painting.test.ts:133`, `api/accountSketchStyle.test.ts:129`, `tests/e2e/pictureStyles.spec.ts`, `tests/e2e/sketches.spec.ts:268`

**Interfaces:**
- Produces: `StyleLabel` props `{ style: string; variant: string | null; recipeOnly: boolean; onOpen: () => void }`; text `styleAndVariant(style, variant)`, plus `'{style} · for this recipe only'` → `'{style} · nur für dieses Rezept'` when `recipeOnly` (replaces `'{style} · this recipe only'`). Shown in `RecipeDetail` whenever the hero shows a painting; not on cards.
- Settings line under the chips, always: `'Applies to all recipes except those you chose a style for yourself.'` → `'Gilt für alle Rezepte, außer denen, für die du selbst einen Stil gewählt hast.'`
- **A small art lexicon in Settings (owner's request, 2026-12-14):** Settings shows the seven styles as a list of rows instead of chips. Each row is a button (`aria-pressed`, full width, at least 44 px) whose accessible name is the style's name; under the name, in smaller text and linked by `aria-describedby`: the epoch, two sentences on what the pictures look like, and the best-known painters. The chosen row is marked like a chosen chip (soft green, a tick). Painter names are wanted here (the no-painter rule is for the release note only). `export function styleEntry(id: PictureStyleId): { era: string; text: string; known: string | null }` in `src/lib/pictureStyles.ts`, English marked with `msg()`, translated where shown. Texts, English → German, verbatim:
  - baroque — era `'around 1600–1750'` → `'um 1600–1750'`; text `'Dark, calm still lifes in oil, like the Dutch breakfast pieces of the 17th century: muted tones, deep shadows, gleaming silver, pewter and glass. The pictures here follow Willem Claesz. Heda.'` → `'Dunkle, ruhige Stillleben in Öl wie die holländischen Frühstücksbilder des 17. Jahrhunderts: gedämpfte Töne, tiefe Schatten, glänzendes Silber, Zinn und Glas. Vorbild für die Bilder hier ist Willem Claesz. Heda.'`; known `'Best-known painters: Rembrandt, Peter Paul Rubens, Johannes Vermeer, Caravaggio'` → `'Bekannte Maler: Rembrandt, Peter Paul Rubens, Johannes Vermeer, Caravaggio'`
  - impressionism — `'around 1860–1890'` → `'um 1860–1890'`; `'Quick, loose brushstrokes, bright light and fresh colours; things are suggested rather than drawn in detail. The pictures here follow the late still lifes of Édouard Manet.'` → `'Schnelle, lockere Pinselstriche, helles Licht und frische Farben; die Dinge werden angedeutet statt genau gezeichnet. Vorbild für die Bilder hier sind die späten Stillleben von Édouard Manet.'`; `'Best-known painters: Claude Monet, Pierre-Auguste Renoir, Edgar Degas, Édouard Manet'` → `'Bekannte Maler: Claude Monet, Pierre-Auguste Renoir, Edgar Degas, Édouard Manet'`
  - cezanne — `'around 1880–1905'` → `'um 1880–1905'`; `'Short, slanting brushstrokes in small patches of colour, warm earth tones and solid, almost geometric shapes, as if seen from two sides at once. The pictures here follow the still lifes of Paul Cézanne.'` → `'Kurze, schräge Pinselstriche in kleinen Farbflächen, warme Erdtöne und feste, fast geometrische Formen, wie von zwei Seiten zugleich gesehen. Vorbild für die Bilder hier sind die Stillleben von Paul Cézanne.'`; `'Best-known painters: Paul Cézanne, Vincent van Gogh, Paul Gauguin, Georges Seurat'` → `'Bekannte Maler: Paul Cézanne, Vincent van Gogh, Paul Gauguin, Georges Seurat'`
  - cubism — `'around 1907–1925'` → `'um 1907–1925'`; `'The dish broken into flat, interlocking planes and shown from several sides at once, in calm blues, browns and ochres. The pictures here follow the still lifes of Juan Gris.'` → `'Das Gericht wird in flache, ineinandergreifende Flächen zerlegt und von mehreren Seiten zugleich gezeigt, in ruhigem Blau, Braun und Ocker. Vorbild für die Bilder hier sind die Stillleben von Juan Gris.'`; `'Best-known painters: Pablo Picasso, Georges Braque, Juan Gris, Fernand Léger'` → `'Bekannte Maler: Pablo Picasso, Georges Braque, Juan Gris, Fernand Léger'`
  - pop — `'around 1955–1970'` → `'um 1955–1970'`; `'Everyday things made big and bold. Each scene gets one of three kinds: cake in paint as thick as frosting, a screen print in bright flat colours, or a giant soft sculpture in a gallery.'` → `'Alltägliches wird groß und knallig. Jede Szene bekommt eine von drei Spielarten: Kuchen in Farbe so dick wie Zuckerguss, ein Siebdruck in leuchtenden Flächen oder eine riesige Stoffskulptur in einer Galerie.'`; `'Best-known artists: Andy Warhol, Roy Lichtenstein, Wayne Thiebaud, Claes Oldenburg'` → `'Bekannte Künstler: Andy Warhol, Roy Lichtenstein, Wayne Thiebaud, Claes Oldenburg'`
  - modern — `'20th century to today'` → `'20. Jahrhundert bis heute'`; `'Two kinds: reduced to a few bold shapes and fields of colour, as in geometric abstraction, or a flat, playful illustration as in a food magazine today.'` → `'Zwei Spielarten: auf wenige kräftige Formen und Farbflächen reduziert wie in der geometrischen Abstraktion, oder eine flächige, verspielte Illustration wie in einem heutigen Food-Magazin.'`; `'Best-known painters: Piet Mondrian, Josef Albers, Ellsworth Kelly'` → `'Bekannte Maler: Piet Mondrian, Josef Albers, Ellsworth Kelly'`
  - surprise — `'different every time'` → `'jedes Mal anders'`; `'For every picture the AI comes up with an idea of its own, the style included. Anything can happen, surprises too.'` → `'Für jedes Bild denkt sich die KI eine eigene Idee aus, auch den Stil. Alles ist möglich, auch Überraschungen.'`; known null

- [ ] **Step 1: Failing tests:** update the "Surprise me" assertions to "Creative"; add to `pictureStyles.spec.ts`:
  - `the painting always carries its style, with the variant, and "for this recipe only" when it is not your own`
  - in `your style in Settings`: `Settings says the style applies to all recipes except those with their own choice`
  - in `your style in Settings`: `each style is a row with its epoch, what it looks like and its best-known painters, and the rows fit a 360 px phone`
  - unit, `src/lib/pictureStyles.test.ts`: `every offered style has an epoch and a text, every style but Creative names painters, and all of it has German`
  - German case: label `"Barock · nur für dieses Rezept"`, chip `Kreativ`
- [ ] **Step 2: Run** `npx vitest run tests/unit/sketchPrompt.test.ts api/_lib/painting.test.ts api/accountSketchStyle.test.ts` and `npx playwright test tests/e2e/pictureStyles.spec.ts tests/e2e/sketches.spec.ts --trace off` → FAIL.
- [ ] **Step 3: Implement.** `grep -rn "Surprise me"` afterwards finds only the old changelog entry, its German, CLAUDE.md (Task 8) and code comments.
- [ ] **Step 4: Run** the same commands plus `npx vitest run src/i18n` → PASS.
- [ ] **Step 5: Commit** `Pictures: Creative, the style always on the painting, and what your style applies to`.

---

### Task 6: The overview: large picture, where the style comes from, styles, variants, this picture

**Files:**
- Modify: `src/components/pictures/PictureOverview.tsx` (shell, preview state, large picture, source line)
- Create: `src/components/pictures/StyleStrip.tsx`, `VariantRow.tsx`, `ThisPictureBlock.tsx`
- Delete: `src/components/pictures/StyleRow.tsx`
- Modify: `src/lib/pictureStyles.ts` (+ tests in `src/lib/pictureStyles.test.ts`)
- Modify: `src/i18n/de/pictures.ts`, `tests/e2e/support/mockPictures.ts`
- Test: `tests/e2e/pictureStyles.spec.ts`

**Interfaces:**
- Consumes: `useAsCover`, `repaint`, `backToMyStyle`, `coverChoice` (Task 3); 409/422 from Task 2.
- Produces in `src/lib/pictureStyles.ts`:
  ```ts
  export type StyleTileState = 'painted' | 'waiting' | 'missing';
  export function styleTiles(scene: SceneWithPictures, chosen: Record<string, string>, waiting: string[]): { style: PictureStyleId; picture: ScenePicture | null; state: StyleTileState }[]; // the seven offered styles in PICTURE_STYLES order; picture = the chosen one of that style, else its oldest
  export function variantTiles(scene: SceneWithPictures, style: PictureStyleId): { variant: string | null; picture: ScenePicture | null }[]; // Pop/Modern: every variant, picture or null; Creative: every picture; other styles: every picture when more than one, else []
  ```
- Preview model: `preview: { style: PictureStyleId; pictureId: string | null }`, starting at `view.style` / `view.picture_id`. Tapping a tile previews; nothing is written until **Use as cover**.
- Top to bottom: title "Paintings" with the recipe title small under it (replaces `'{title} in every style'`); the large picture of the preview (or, for a waiting style, the sentence and **Paint now**; for a missing one, **Paint now**; on an earlier scene, the legacy hint instead of Paint now); the source line; `StyleStrip` (one row, `overflow-x-auto`, the tapped tile scrolled into view, the large picture stays on screen); `VariantRow` when `variantTiles` is non-empty (missing variant: dashed tile "Paint as {variant}"; Creative: a last tile **New idea**); `ThisPictureBlock`.
- `ThisPictureBlock`: **Use as cover** (`coverChoice({ kind: 'painting' }, …)` through `useAsCover`) or "This is the cover" with a tick when the previewed picture is what the recipe shows; under it, when the previewed style differs from `own_style`, the hint line; **Back to my style** while `recipe_style` is set.
- New strings (English → German):
  - `'Your style from Settings: {style}'` → `'Dein Stil aus den Einstellungen: {style}'`
  - `'For this recipe only: {style}'` → `'Nur für dieses Rezept: {style}'`
  - `'This recipe then shows {style} instead of your style.'` → `'Dieses Rezept zeigt dann {style} statt deines Stils.'`
  - `'This picture'` → `'Dieses Bild'`
  - `'Arrives by tomorrow'` → `'Kommt bis morgen'`; `'{style}, arrives by tomorrow'` → `'{style}, kommt bis morgen'` (tile's accessible name)
  - `'This picture is painted together with others and arrives by tomorrow.'` → `'Dieses Bild wird mit anderen zusammen gemalt und kommt bis morgen.'`
  - `'Paint now'` → `'Jetzt malen'`; `'Counts as one of your {n} pictures a day.'` → `'Zählt als eines deiner {n} Bilder pro Tag.'` (`n` = `PICTURE_DAILY_LIMIT`)
  - `'Paint as {variant}'` → `'Als {variant} malen'`; `'New idea'` → `'Neue Idee'`
  - `'An earlier picture exists in one style only. New scene paints every style.'` → `'Ein früheres Bild gibt es nur in einem Stil. „Neue Szene“ malt alle Stile.'`
- Removed keys: `'{title} in every style'`, `'Use for this recipe'`, `'Repaint only this picture'`, `'Repaint as:'`, `'Paint in this style'`, `'Paint as:'`, `'Show the painting instead of the photo'`, `'Show the photo'`, `'Being painted…'`, `'Differs from your style ({style})'`, `'Show this one'`, `'Scene: {title}'`.

- [ ] **Step 1: Failing unit tests** in `src/lib/pictureStyles.test.ts`: `styleTiles marks waiting and missing styles and uses the chosen picture`; `variantTiles lists every Pop Art variant with null for the missing; Creative lists its pictures; Baroque with one picture lists none`.
- [ ] **Step 2: Failing e2e** in `pictureStyles.spec.ts` (rewrite the cases that used removed texts):
  - `the overview is titled Paintings with the recipe under it, and at 390 px the large picture stays in view after tapping the last style`
  - `a style ordered in Batch mode says it arrives by tomorrow, with no spinner, and Paint now paints it at once`
  - `a style the scene has offers no repaint; Pop Art offers Paint as for a missing variant; Creative offers New idea`
  - `tapping a style only previews it; Use as cover sets it for this recipe, the source line says so, and Back to my style takes it away`
  - `an earlier scene offers no Paint now and points to New scene`
  - keep `at 360 px the overview fits without sideways scrolling` and the used-up allowance case
- [ ] **Step 3: Run** `npx vitest run src/lib/pictureStyles.test.ts` and `npx playwright test tests/e2e/pictureStyles.spec.ts --trace off` → FAIL.
- [ ] **Step 4: Implement.** Remove `setPaintingOverPhoto`, `useStyleHere` and `showPicture` from `usePictureView` (and their tests) now that nothing calls them. Paint now / Paint as / New idea call `repaint(style, variant)`; while it runs the large picture shows a spinner and the buttons are disabled; on success the preview moves to the new picture.
- [ ] **Step 5: Run** both, plus `npx vitest run src/i18n` → PASS.
- [ ] **Step 6: Commit** `Pictures: the Paintings overview keeps the picture in view, previews styles and says where the style comes from`.

---

### Task 7: Scenes: switching, New scene, deleting with Undo

**Files:**
- Create: `src/hooks/usePendingDelete.ts`, `src/hooks/usePendingDelete.test.ts`
- Create: `src/components/pictures/ScenesBlock.tsx` (replaces `OtherScenes.tsx`, deleted)
- Modify: `src/components/pictures/PictureOverview.tsx`, `ThisPictureBlock.tsx` (Delete this picture)
- Modify: `src/i18n/de/pictures.ts`, `tests/e2e/support/mockPictures.ts`
- Test: `tests/e2e/pictureStyles.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export const UNDO_MS = 5000;
  export function usePendingDelete<T extends { id: string }>(commit: (item: T) => Promise<void>, ms?: number): {
    pending: T | null; schedule(item: T): void; undo(): void; flush(): Promise<void>;
  };
  ```
  One pending item; scheduling another commits the first at once; `flush` commits now (and is called by the overview's close and on unmount); each item is committed at most once.
- `ScenesBlock`: heading "Scenes", the current scene's title, **New scene**, then the other scenes newest first ("by <name>" as before). Tapping a scene: it is shown at once (the large picture switches to `previewOfScene(scene, view.wanted_style)`), a small spinner on its row, every scene row disabled until `useScene` answers; the server's view then replaces the guess.
  `export function previewOfScene(scene: SceneWithPictures, wanted: string): ScenePicture | null` in `src/lib/pictureStyles.ts` (the wanted style's chosen-or-oldest picture, else the scene's oldest).
- New scene: while it paints the large picture is a dashed area "Painting a new scene…"; on failure the old one returns and the error is said.
- Delete (owner only, as now): a scene row's **Delete scene**, and **Delete this picture** in `ThisPictureBlock` for a variant or Creative idea not shown. Both ask nothing: the row/tile becomes "Scene deleted · Undo" / "Picture deleted · Undo" for `UNDO_MS`; with connected people (`names` non-empty) "Scene deleted, also for {names}" (names joined ", ").
- New strings: `'Scenes'` → `'Szenen'`; `'Painting a new scene…'` → `'Neue Szene wird gemalt…'`; `'Scene deleted'` → `'Szene gelöscht'`; `'Scene deleted, also for {names}'` → `'Szene gelöscht, auch für {names}'`; `'Picture deleted'` → `'Bild gelöscht'`; `'Undo'` exists. Removed: `'Delete this scene for everyone?'`, `'Delete this picture for everyone?'`.

- [ ] **Step 1: Failing unit tests** in `usePendingDelete.test.ts` (fake timers): `commits after 5000 ms`; `undo within the window commits nothing`; `flush commits at once, and the timer does not commit again`; `scheduling a second item commits the first at once`. And in `pictureStyles.test.ts`: `previewOfScene prefers the wanted style, else the oldest picture`.
- [ ] **Step 2: Failing e2e** in `pictureStyles.spec.ts`:
  - `switching to another scene shows it at once with a spinner on its row, and a double tap sends one request`
  - `switching to an earlier scene sends use-scene only, and nothing paints`
  - `deleting a scene asks nothing, offers Undo for 5 s, and Undo keeps it`
  - `closing the overview within 5 s deletes at once, once`
  - `with a connected person the line names them`
  - `New scene shows "Painting a new scene…" in place of the picture, and the old picture comes back if it fails`
  - `Delete this picture is offered for a variant not shown, and undone like a scene`
  - rewrite `New scene tapped twice quickly…` and `Other scenes name who made a scene…` for the new block.
- [ ] **Step 3: Run** `npx vitest run src/hooks/usePendingDelete.test.ts src/lib/pictureStyles.test.ts` and `npx playwright test tests/e2e/pictureStyles.spec.ts --trace off` → FAIL.
- [ ] **Step 4: Implement** to the interfaces.
- [ ] **Step 5: Run** both, plus `npx vitest run src/i18n` → PASS.
- [ ] **Step 6: Commit** `Pictures: scenes switch at once, New scene shows it is painting, deletes can be undone`.

---

### Task 8: Random style in Settings (owner's request, 2026-12-14)

The owner asked for a "Zufällig" choice in Settings: every recipe that follows the person's own style (no style chosen for that recipe) shows a style picked at random, and pressing the button again deals the styles out anew.

**Files:**
- Modify: `src/components/SettingsPicturesStyle.tsx` also folds the lexicon rows
- Modify: `supabase/migrations/0095_picture_cover_photo.sql` (not yet shipped: add the column and change `picture_view` there; `EXPECTED_SCHEMA` stays `'0095'`)
- Modify: `supabase/tests/picture_cover_photo.test.sql`
- Modify: `shared/sketchPrompt.ts` (`RANDOM_STYLE`), `src/types.ts` (`PictureView.random_style`), `src/hooks/useSettings.ts`, `src/hooks/usePictureStyle.ts`, `src/components/SettingsPicturesStyle.tsx`, `src/components/pictures/PictureOverview.tsx` (source line), `src/lib/pictureStyles.ts` (`styleEntry` for random), `src/i18n/de/pictures.ts`, `tests/e2e/support/mockPictures.ts`
- Test: `src/hooks/useSettings.test.ts`, `src/lib/pictureStyles.test.ts`, `tests/e2e/pictureStyles.spec.ts`

**Interfaces:**
- `export const RANDOM_STYLE = 'random' as const;` in `shared/sketchPrompt.ts`; a person's `settings.sketch_style` may be a `PictureStyleId` or `'random'` (never the global row's: the admin default stays one of six styles). `isPictureStyle('random')` stays false.
- `settings.sketch_seed integer` (null until first shuffled). `picture_view()`: when the viewer's own setting is `'random'`, their own style for this recipe is the offered style at index `abs(hashtext(p_recipe::text || ':' || coalesce(v_seed, 0)::text)) % 7` of `array['baroque','impressionism','cezanne','cubism','pop','modern','surprise']` (Creative included); `own_style` answers that resolved style, and a new key `random_style boolean` says it came from Random. The scene is chosen before the style and Random never touches it, so a random picture always comes from the scene the person sees; a drawn style that scene lacks yet falls to the gap rule within the same scene. Everything after it (wanted style, gap rule, recipe-only choice) is unchanged, so a recipe with its own style keeps it, and the server's paths that paint "the style the person sees" get a real style.
- `useSettings`: reads and saves `sketch_style` including `'random'`; choosing Random and saving writes a new `sketch_seed` (a random positive 31-bit integer) with it. Before the column exists, the save retries without `sketch_seed` (PGRST204/42703 naming it).
- `usePictureStyle` gains `shuffle(): Promise<boolean>`: writes a new `sketch_seed` on the person's own row at once (asks the row back), then the caller re-reads the list quietly (as after a saved style).
- Settings: an eighth row at the end of the lexicon list, `styleEntry('random')`: name `'Random'` → `'Zufällig'`; era `'a different style for every recipe'` → `'jedes Rezept ein anderer Stil'`; text `'Every recipe you have not chosen a style for shows a style picked at random, Creative included. Shuffle again deals them out anew.'` → `'Jedes Rezept, für das du keinen eigenen Stil gewählt hast, zeigt einen zufällig gewählten Stil, auch Kreativ. „Neu mischen“ verteilt die Stile neu.'`; known null. While Random is the saved style, a button under the list: `'Shuffle again'` → `'Neu mischen'` (acts at once, disabled while it runs; failure said under it in `role="alert"`).
- **The lexicon folds (owner, 2026-12-14):** each style row shows only its name and epoch until tapped; tapping a row chooses it (as now) and unfolds its text and painters; the chosen row stays unfolded, the others fold. The row keeps `aria-pressed`, gains `aria-expanded`, and the unfolded part stays its `aria-describedby` target (rendered only while unfolded). Random's row folds the same way.
- Overview source line when `view.random_style`: `'Random from Settings: {style}'` → `'Zufällig aus den Einstellungen: {style}'` (replaces "Your style from Settings: …"; the recipe-only line is unchanged).
- The Admin → System default-style chips never offer Random (the server's `saveSketchStyle` already refuses non-styles).

- [ ] **Step 1: Failing tests.**
  - pgTAP (bump `plan()`): with the reader's `sketch_style = 'random'` and `sketch_seed = 7`: `picture_view(recipe, reader) ->> 'own_style'` is one of the seven styles and `random_style` is true; the same call twice gives the same style; with a recipe-only style set, `wanted_style` is that style; over ten recipes of the fixture (as superuser inserts), at least two different `own_style` values; with seed changed to 8 the answer is still one of the seven. Random never changes the scene: with the reader's chosen scene set, `scene_id` under Random equals `scene_id` with a fixed style, and the picture shown belongs to that scene (owner's rule, 2026-12-14: random pictures always come from the scene currently shown).
  - `useSettings.test.ts`: `choosing Random and saving writes sketch_style random with a new seed`; `a save before the seed column exists retries without it`.
  - `pictureStyles.test.ts`: `styleEntry gives Random an era and a text, and German for both`.
  - e2e `pictureStyles.spec.ts` (in `your style in Settings`): `Random is the last row; saving it shows Shuffle again, which writes a new seed at once and reloads the list`; `the lexicon shows names and epochs only, and a tapped row unfolds its text while the others fold`; and `the overview says "Random from Settings: <style>" for a recipe that follows Random`.
- [ ] **Step 2: Run** `npx vitest run src/hooks/useSettings.test.ts src/lib/pictureStyles.test.ts` and `npx playwright test tests/e2e/pictureStyles.spec.ts --trace off` → FAIL.
- [ ] **Step 3: Implement** to the interfaces.
- [ ] **Step 4: Run** the same, plus `npx vitest run src/i18n api/_lib/systemCheck.test.ts`, `npm run build` → PASS.
- [ ] **Step 5: Commit** `Pictures: Random in Settings gives every recipe its own style, and Shuffle again deals them anew`.

---

### Task 9: Release note, CLAUDE.md, full run

**Files:**
- Modify: `src/lib/changelog.ts` (new first entry `id: '2027-01-29'`, `date: '2026-12-14'`), its German in `src/i18n/de/admin.ts` next to the other release notes
- Modify: `CLAUDE.md` (component lines for `pictures/`, `RecipeGallery`, `StyleLabel`, `SettingsPicturesStyle`; the three picture bullets: per-reader cover and `cover_photo` in `PAINTING_FIELDS`, switching never paints, once-per-scene repaint rule, `discarded`, Creative; `EXPECTED_SCHEMA` '0095')

- [ ] **Step 1: Release note**, no painter names. Title "Paintings: clearer, and a cover of your own" → "Gemälde: übersichtlicher, und ein eigenes Titelbild". Items (with German):
  - "A recipe's paintings now have their own overview, which keeps the large picture in view while you look through the styles." → "Die Gemälde eines Rezepts haben eine eigene Übersicht, in der das große Bild sichtbar bleibt, während du die Stile durchsiehst."
  - "A style still on its way says it arrives by tomorrow. Paint now paints it at once." → "Ein Stil, der noch unterwegs ist, sagt, dass er bis morgen kommt. „Jetzt malen“ malt ihn sofort."
  - "Switching scenes is instant and paints nothing. Deleting a scene or a picture can be undone for a few seconds." → "Szenen wechseln sofort und malen nichts. Eine gelöschte Szene oder ein gelöschtes Bild lässt sich ein paar Sekunden lang zurückholen."
  - "Use as cover works for photos and paintings, and everyone who sees a recipe chooses their own cover." → "„Als Titelbild verwenden“ geht für Fotos und Gemälde, und jede Person, die ein Rezept sieht, wählt ihr eigenes Titelbild."
  - "Surprise me is now called Creative, with New idea for another one." → "„Überrasch mich“ heißt jetzt „Kreativ“, mit „Neue Idee“ für eine weitere."
  - "A painting always shows its style." → "Ein Gemälde zeigt immer seinen Stil."
  - "Settings explain every style, with its epoch and best-known painters, and Random gives every recipe a style of its own." → "Die Einstellungen erklären jeden Stil mit Epoche und bekanntesten Malern, und „Zufällig“ gibt jedem Rezept einen eigenen Stil."
- [ ] **Step 2: Run** `npx vitest run src/lib/changelog.test.ts src/i18n` and `npx playwright test tests/e2e/whatsNew.spec.ts --trace off` → PASS.
- [ ] **Step 3: Full run:** `npm run lint`, `npm run build`, `npm run test`, `npx playwright test --trace off` (Playwright symlink per CLAUDE.md) → all PASS; screenshots of the overview at 390 and 1280 px (scratchpad) looked at.
- [ ] **Step 4: Commit** `Pictures: release note and CLAUDE.md for the overview fixes`, push, open the PR against master (after #146) with the Review Focus as its test list.

---

### After the merge (not a task)

Once the PR is merged and deployed: delete the 7 earlier scenes whose only picture is a marker drawing, then their 7 files. The files need the service key, fetched only after the owner's explicit approval at that moment.
