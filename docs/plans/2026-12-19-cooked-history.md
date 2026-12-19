# Cooked history Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person marks the days they cooked a recipe; the recipe, the card, the filters and the sort use it.

**Architecture:** One table `recipe_cooked` (one row per recipe, person and day) under RLS, two computed fields on `recipes` (`last_cooked`, `cooked_count`) that answer for the reader, named in the list reads like the painting fields. The browser writes its own rows; no endpoint, no AI.

**Tech Stack:** Supabase (Postgres, RLS, PostgREST computed fields, pgTAP), React 19, Zustand, Vitest, Playwright.

**Spec:** `docs/design/2026-12-19-cooked-history.md`

## Global Constraints

- Migration `supabase/migrations/0097_recipe_cooked.sql`; `EXPECTED_SCHEMA` in `api/_lib/systemCheck.ts` becomes `'0097'`.
- `recipe_cooked (recipe_id uuid → recipes on delete cascade, user_id uuid → auth.users on delete cascade default auth.uid(), cooked_on date not null, created_at timestamptz default now())`, primary key `(recipe_id, user_id, cooked_on)`.
- RLS: select/insert/delete own rows only; insert only for a recipe the person may read; no update policy. `cooked_on` between `2000-01-01` and `current_date + 1`.
- `cooked_on` is the browser's local date (`YYYY-MM-DD` from local time, never `toISOString()`).
- Computed fields answer for `auth.uid()`; for the service key (no uid) they are null / 0.
- Every read that names the fields retries without them when the error names `last_cooked` or `cooked_count` (the minutes before the migration job).
- Share copies do not take the history (nothing to do: no copy code reads the table).
- English is the i18n key; every new text needs German in `src/i18n/de/` with "du". Stored filter/sort values stay English.
- Must fit 320 px and German; buttons ≥ 44 px on a phone.
- Release note: title "Cooked" / „Gekocht“, `id` one more than the newest id on master at PR time (`2027-02-01` today, `2027-02-02` if PR 151 has merged), `date` the day it ships. No painter names. No note for admin-only changes.
- No model ids in commits or PR text.

## Review Focus

- **Midnight / time zone:** marking at 00:30 local stores today's local date, not yesterday's UTC date → unit test on `localDay()` with a fake clock in a UTC+1 zone.
- **Double tap on Cooked today:** two quick taps store one row and the button shows done → the insert is an upsert ignoring duplicates; hook test with two concurrent calls.
- **Undo after reload of the list:** undo removes exactly the row it added, not a row the person had already for that day (if today was already marked, there is nothing to undo) → hook test.
- **Linked account's recipe:** a reader can mark a connected account's recipe for themselves; the owner sees nothing of it → pgTAP case.
- **Migration not yet run:** list, filter and sort still load (filter/sort for cooked fall back to no filter / newest) → store test with an error naming `last_cooked`.

---

### Task 1: Table, computed fields, pgTAP

**Files:**
- Create: `supabase/migrations/0097_recipe_cooked.sql`, `supabase/tests/recipe_cooked.test.sql`
- Modify: `api/_lib/systemCheck.ts` (`EXPECTED_SCHEMA = '0097'`), `api/_lib/systemCheck.test.ts` if it pins the value

**Interfaces:**
- Produces: table `public.recipe_cooked`; `public.last_cooked(r public.recipes) returns date`; `public.cooked_count(r public.recipes) returns integer`. Both `stable`, `security invoker` (RLS already limits to own rows; filter on `user_id = auth.uid()` explicitly), granted to `authenticated, service_role`, revoked from `public, anon`. Follow the shape of `public.cover_photo` in 0095.
- `admin_usage()` (0075): add `recipe_cooked.created_at` as an activity source, like the other "saved anything" tables. Copy the function as it stands in the newest migration that defines it and add one union branch.

- [ ] **Step 1: Write the pgTAP file** with these cases (make every write `as authenticated` via `set_config('request.jwt.claims', …)` + `set local role authenticated`, as `security_review.test.sql` does; never call a function as a role without EXECUTE — the local Postgres crashes):
  - owner inserts today for own recipe → ok; `cooked_count` = 1, `last_cooked` = today
  - same row again → `23505` (primary key)
  - insert for a recipe of an unlinked stranger → `42501` (RLS)
  - insert for a linked account's recipe (accepted link) → ok; the recipe's owner reads `cooked_count` = 0 for it
  - stranger selects owner's rows → 0 rows; stranger deletes owner's row → 0 rows affected
  - `cooked_on = current_date + 2` → `23514`; `1999-12-31` → `23514`
  - update of `cooked_on` by owner → refused (no policy: 0 rows)
  - deleting the recipe deletes its rows
  - `admin_usage(7)` counts the person as active on that day
- [ ] **Step 2: Run** `npx supabase test db` (see CLAUDE.md for the minimal `supabase start -x …`). Expected: FAIL, relation does not exist.
- [ ] **Step 3: Write the migration** (table, check constraint, RLS policies, the two functions with comments, grants, `admin_usage` update). Insert policy `with check (user_id = auth.uid() and exists (select 1 from public.recipes r where r.id = recipe_id))` — the subselect runs under `recipes_select`, so it means "may read".
- [ ] **Step 4: Run** `npx supabase test db` → all files PASS. Bump `EXPECTED_SCHEMA`; `npx vitest run api/_lib/systemCheck.test.ts` PASS.
- [ ] **Step 5: Commit** "Cooked history: table and computed fields (0097)".

### Task 2: Reads, filters and sort in the store

**Files:**
- Modify: `shared/paintingFields.ts`, `src/store/recipeStore.ts`, `src/lib/constants.ts`, `src/types.ts`
- Test: `src/store/recipeStore.test.ts`, `tests/unit/paintingFields.test.ts`

**Interfaces:**
- Consumes: Task 1's field names.
- Produces:
  - `COOKED_FIELDS = 'last_cooked, cooked_count'`; `RECIPE_SELECT = '*, painting, painting_over_photo, cover_photo, last_cooked, cooked_count'`. `missingPaintingFields()` also true for an error naming `last_cooked`/`cooked_count`; `readWithPainting()` first retries without the cooked fields alone when the error names them (same idea as `withoutCoverPhoto`), then as today. `MEAL_PLAN_SELECT` unchanged.
  - `Recipe.last_cooked?: string | null` (`YYYY-MM-DD`), `Recipe.cooked_count?: number`.
  - Filter keys in `src/lib/constants.ts`: `COOKED_NOT_LATELY = 'Cooked: not for a while'`, `COOKED_NEVER = 'Cooked: never'`, `COOKED_LATELY_DAYS = 60`. In `applyTagFilter`: not lately → `.or(\`last_cooked.is.null,last_cooked.lt.${localDay(-60)}\`)`; never → `.is('last_cooked', null)`. Both are slots of one group, `cooked` (one at a time, via `setGroupFilter`).
  - `SORT_OPTIONS` gains `{ value: 'cooked', label: msg('Recently cooked') }`; sort `'cooked'` → `.order('last_cooked', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })`. Move the two duplicated sort switches into one `applySort(query, sortBy)` while there.
  - `localDay(offsetDays = 0, now = new Date()): string` in `src/lib/cookedAgo.ts` (Task 3 owns the file; create it here with this function and its test).
  - Store action `mergeCooked(recipeId: string, last: string | null, count: number)`: sets both fields on the listed recipe.
- [ ] **Step 1: Tests:** `readWithPainting` retries without `last_cooked, cooked_count` and keeps the painting fields when the error names `last_cooked`; `applyTagFilter` with `COOKED_NEVER` calls `is('last_cooked', null)`; with `COOKED_NOT_LATELY` on 2026-12-19 calls `or('last_cooked.is.null,last_cooked.lt.2026-10-20')`; sort `'cooked'` orders by `last_cooked` desc nulls last then `created_at` desc, in `fetchRecipes` and `loadMore`; `localDay(0)` at `2026-12-19T00:30` in `Europe/Berlin` (TZ env) is `2026-12-19`; `mergeCooked` updates only the named recipe.
- [ ] **Step 2:** `npx vitest run src/store/recipeStore.test.ts tests/unit/paintingFields.test.ts src/lib/cookedAgo.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS; `npm run build` PASS.
- [ ] **Step 5: Commit** "Cooked history: list reads, filter and sort".

### Task 3: Wording

**Files:**
- Modify: `src/lib/cookedAgo.ts`, `src/lib/cookedAgo.test.ts`, `src/i18n/de/vault.ts` (or a new `src/i18n/de/cooked.ts`, registered like the others)

**Interfaces:**
- Produces: `cookedAgo(last: string, today?: string): string` (full, for the recipe) and `cookedAgoShort(last: string, today?: string): string` (card). Days between are counted on calendar dates.
  - full: `Cooked today` / `Cooked yesterday` / `Cooked {n} days ago` (2–13) / `Cooked {n} weeks ago` (2–8, floor(days/7)) / `Cooked {n} months ago` (2–11, floor(days/30), at least 2) / `Cooked over a year ago`; a gap of 60–61 days says "2 months". German: „Heute gekocht“, „Gestern gekocht“, „Vor {n} Tagen gekocht“, „Vor {n} Wochen gekocht“, „Vor {n} Monaten gekocht“, „Vor über einem Jahr gekocht“.
  - short: `cooked today`, `cooked yesterday`, `cooked {n} d ago`, `cooked {n} wk. ago`, `cooked {n} mo. ago`, `cooked 1 yr.+ ago`; German „heute gekocht“, „gestern gekocht“, „vor {n} T. gekocht“, „vor {n} Wo. gekocht“, „vor {n} Mon. gekocht“, „vor über 1 J. gekocht“.
  - `cookedCount(n)`: `{n}×` (both languages).
  - Use `tn()` where a plural differs.
- [ ] **Step 1: Tests** at the boundaries 0, 1, 2, 13, 14, 55, 56, 59, 60, 364, 365 days, both lengths, en and de.
- [ ] **Step 2:** `npx vitest run src/lib/cookedAgo.test.ts src/i18n/i18n.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same → PASS.
- [ ] **Step 5: Commit** "Cooked history: wording".

### Task 4: Hook

**Files:**
- Create: `src/hooks/useCookedHistory.ts`, `src/hooks/useCookedHistory.test.ts`

**Interfaces:**
- Consumes: `localDay`, store `mergeCooked`.
- Produces: `useCookedHistory(recipeId: string, initial: { last: string | null; count: number })` →
  `{ last, count, cookedToday: boolean, days: string[] | null, loadDays(): Promise<void>, markToday(): Promise<'added' | 'already'>, unmark(day: string): Promise<void>, addDay(day: string): Promise<void>, busy: boolean, error: string | null }`.
  - `markToday`: `upsert({ recipe_id, cooked_on }, { onConflict: 'recipe_id,user_id,cooked_on', ignoreDuplicates: true }).select()`; a returned row → `'added'`, none → `'already'`. Optimistic: `last`/`count` change at once and revert on error.
  - `unmark`/`addDay` ask for the affected row back and throw when none comes (a silent RLS refusal, see CLAUDE.md).
  - After every change `last`/`count` are recomputed from the known days (or from the change when `days` is null) and handed to `mergeCooked`.
  - One action at a time; a second call while `busy` returns without writing.
- [ ] **Step 1: Tests** (mock supabase like `usePictureView.test.ts`): mark adds and merges; two concurrent `markToday` send one write; `already` changes nothing; undo after `'added'` deletes today's row only; failure reverts and sets `error`; `addDay` before the oldest keeps `last`; `unmark` of the last day sets `last` to the next newest or null.
- [ ] **Step 2–4:** `npx vitest run src/hooks/useCookedHistory.test.ts` FAIL → implement → PASS.
- [ ] **Step 5: Commit** "Cooked history: hook".

### Task 5: The recipe, cook mode, the history sheet

**Files:**
- Create: `src/components/CookedLine.tsx`, `src/components/CookedHistorySheet.tsx`
- Modify: `src/components/RecipeDetail.tsx`, `src/components/CookMode.tsx`, i18n file from Task 3
- Test: `tests/e2e/cookedHistory.spec.ts` (with a mock table that stores rows, as `collections.spec.ts` does)

**Interfaces:**
- Consumes: `useCookedHistory`, `cookedAgo`, `cookedCount`.
- Produces:
  - `CookedLine` under the recipe title (owner and connected accounts alike): text `Last cooked 3 weeks ago · 5×` / `Never cooked` („Noch nie gekocht“) as a button that opens the sheet, and a **Cooked today** / „Heute gekocht“ pill beside it (below it under 360 px). Done state when today is marked: a tick and "Cooked today", `aria-pressed="true"`, tapping it opens the sheet instead of writing. After `'added'`: toast "Marked as cooked today" / „Als heute gekocht markiert“ with **Undo** for `UNDO_MS` (5 s).
  - After the last step in `RecipeDetail`'s step list: "Done? **Cooked today**" („Fertig? **Heute gekocht**“), same action, hidden when today is marked.
  - `CookedHistorySheet` (a `Sheet`, `nested`, inside the recipe's dialog like `CollectionsSheet`): title "Cooked" / „Gekocht“; dates newest first in `dateLocale()` long form, each with a remove button (`aria-label` "Remove {date}"); **Add another day** opens a native `<input type="date" max={localDay()}>`; empty state "Not cooked yet." Errors inline `role="alert"`.
  - `CookMode` gets `onCooked?: () => Promise<'added' | 'already'>` and `cookedToday?: boolean`; when it closes after the last step was reached and `!cookedToday`, `RecipeDetail` shows a toast "Mark as cooked today?" / „Als heute gekocht markieren?“ with action **Cooked today**. Track "reached last step" in CookMode and pass it to `onClose(reachedEnd: boolean)` — keep the existing `onClose()` callers working.
- [ ] **Step 1: e2e tests:** mark from the line → text "Cooked today · 1×" and a row stored; Undo → row gone, "Never cooked"; a second tap opens the sheet and stores nothing; mark after the last step; sheet lists two days, remove one, add yesterday; cook mode: go to last step, close → toast, action stores today; at 320 px nothing overflows the dialog (bounding boxes inside); German labels.
- [ ] **Step 2:** start the dev server (`VITE_SIGNUP_OPEN=true npm run dev -- --port 5173 --strictPort`, background), `npx playwright test tests/e2e/cookedHistory.spec.ts --trace off` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same → PASS; also `recipeActions.spec.ts recipeFullScreen.spec.ts cookMode.spec.ts safeArea.spec.ts` PASS.
- [ ] **Step 5: Commit** "Cooked history: in the recipe and cook mode".

### Task 6: Card, filters, sort

**Files:**
- Modify: `src/components/RecipeCard.tsx`, `src/components/FilterBar.tsx`, `src/components/SortButton.tsx` (only if it does not read `SORT_OPTIONS` already), `src/lib/tags.ts` (group `cooked` for `setGroupFilter` / `chosenInGroup`, `tagLabel` for the two keys), i18n
- Test: `src/lib/tags.test.ts`, extend `tests/e2e/cookedHistory.spec.ts`

**Interfaces:**
- Consumes: Task 2 keys and sort, `cookedAgoShort`.
- Produces: the card shows `cookedAgoShort(last_cooked)` in the meta line (beside time and servings, same text colour), nothing when null. The Filters sheet gets a last group **Cooked** / „Gekocht“ with chips **Not for a while** / „Länger nicht“ and **Never** / „Noch nie“; chosen, it shows as a chip in the row like other groups. Sort menu lists **Recently cooked** / „Zuletzt gekocht“.
- [ ] **Step 1: Tests:** `setGroupFilter(['Vegetarian'], 'cooked', COOKED_NEVER)` keeps Vegetarian and replaces the other cooked key; e2e: card shows "cooked 3 wk. ago" for a recipe cooked 21 days ago; choosing Never sends `last_cooked=is.null`; sort sends `order=last_cooked.desc.nullslast,created_at.desc`; marking a recipe updates its card without a reload.
- [ ] **Step 2–4:** FAIL → implement → PASS (`npx vitest run src/lib/tags.test.ts`, the e2e file, plus `tagFilters.spec.ts recipeCards.spec.ts headerFit.spec.ts language.spec.ts`).
- [ ] **Step 5: Commit** "Cooked history: card, filter and sort".

### Task 7: Wrap-up

**Files:**
- Modify: `src/lib/changelog.ts`, `src/i18n/de/admin.ts` (release note German), `CLAUDE.md`

- [ ] **Step 1:** Release note "Cooked" / „Gekocht“: one item — "Mark the days you cooked a recipe: it shows when you last made it and how often, and the list can show what you have not cooked for a while." / „Markiere, an welchen Tagen du ein Rezept gekocht hast: Es zeigt, wann du es zuletzt gemacht hast und wie oft, und die Liste zeigt dir, was du länger nicht gekocht hast.“ Id per Global Constraints.
- [ ] **Step 2:** CLAUDE.md: `recipe_cooked` in the table list; a Key Patterns bullet "Cooked history (migration 0097)" naming the table, the computed fields and that list reads must name them, the filter/sort keys, local dates, tests.
- [ ] **Step 3:** `npm run lint && npm run test && npm run build` PASS; full `npm run test:e2e -- --trace off` PASS.
- [ ] **Step 4: Commit** "Cooked history: release note and docs", push, open the PR against master.
