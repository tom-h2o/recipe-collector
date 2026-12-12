# Cook mode shows each step's share of an ingredient — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a recipe splits an ingredient across steps ("die Hälfte der Butter … die restliche Butter"), cook mode's "For this step" shows what *this* step uses ("50 g Butter · ½ of 100 g"), and a split ingredient counts as done only when every part of it is ticked.

**Architecture:** A per-step mapping `{ ingredient index, how much }` is stored on the recipe (`recipes.step_uses`, migration 0093) together with a fingerprint of the text it was made from. It is made by one AI call **the first time cook mode is opened** for that version of the recipe (a branch of `/api/scale`, like "Ask about this recipe"), and is used only while the fingerprint still matches; otherwise cook mode falls back to today's word matching (`src/lib/stepIngredients.ts`). Two existing faults that the feature would inherit are fixed first: `scaleAmount()` mishandles fractions and decimal commas, and the app's cook mode ignores the servings the recipe is scaled to.

**Tech Stack:** React 19 + Vite SPA, Zustand store, Supabase (Postgres, RLS, pgTAP), Vercel functions, `generateJson()` (Claude first, Gemini as backup), Vitest, Playwright.

**Status (2026-12-12):** Tasks 1 and 2 are done, on their own, as bug fixes: the feature itself (Tasks 3–8) is not decided yet. Task 2 shipped `CookShown` with `title`, `ingredients` and `instructions` only; Task 6 adds `scale` and `translated`.

**Spec:** `future_improvements.md` → "Cook mode shows each step's share of an ingredient" (written 2026-11-25), as amended by **Decisions** below. Task 8 replaces that section with a pointer to this plan.

---

## Why, with numbers (production, 2026-12-12)

- 58 recipes, 738 ingredient amounts.
- 11 recipes have steps that split something: "Das restliche Öl …", "heat remaining 2 Tbsp", "Restliches Olivenöl (50 ml)", "Die restliche Milch aufkochen", "Die restlichen Schokoladenchips darauf verteilen". Some splits are not ingredients at all: "Die Hälfte der Füllung", "den restlichen Teig". Those are things made earlier and must show nothing.
- 73 amounts are fractions (30 written `1/2`, 43 written `½`) and 2 use a decimal comma. `scaleAmount()` turns `1/2` × 2 into `2/4` and leaves `½` unscaled, so the planned "half of it" arithmetic would be wrong for about one amount in ten.

## Decisions

These are the points where this plan departs from or settles the November note. Each can be vetoed before work starts.

1. **Made when cook mode opens, not after every save.** The note put the call into the post-save enrichment. Making it lazily covers every recipe the same way, with one code path and nothing else to build:
   - recipes saved before this feature;
   - recipes that were edited;
   - recipes from a Shortcut import;
   - copies received through a share.

   There is no backfill and no edit hook. A call is spent only on recipes someone actually cooks, once per version of the text. The cost: on the very first open, step 1 shows the word-matched chips for the few seconds the call takes, then switches. Opening a *recipe* still never calls the AI (the rule from the translation work); only opening cook mode does.
2. **It runs on the tag task's model** (`modelFor(settings, 'tag')`, Haiku today), with reasoning lowered (`thinkingFor('tag')`), and is logged as endpoint `step-uses`. This mirrors `yield-unit` and `cover-check`. There is no new `AiTask`, so there is no Settings row and no `task_models` migration.
3. **One unit of the daily allowance, the cook's.** A linked account's recipe is mapped by whoever cooks it and stored on the owner's row with the service key after `userCanReadRecipe`. Translations already work this way.
4. **The mapping, when usable, decides which ingredients a step shows.** It replaces the word matching for that recipe, because it understands pronouns and synonyms. The "x of y" note appears only on a use that is not the whole amount. Word matching stays as the fallback.
5. **"½ Ei":** amounts in a chip are written with fractions (`½`, `⅓`, `⅔`, `¼`, `¾`, `⅛`) wherever the result is one of those, so half of "1 Ei" is "½ Ei", not "0.5 Ei". Elsewhere in the app, scaling keeps the style of the amount it was given.
6. **Indexes, not names, and 1-based towards the model.** The model sees numbered lists and answers with those numbers. The server converts to 0-based indexes before validating and storing. The mapping survives a translation, because a translation keeps the same ingredient and step order (`translationGuard.ts` enforces both counts).
7. **An unusable answer is stored as "no mapping" (`steps: null`) for that fingerprint**, so cook mode does not ask again on every open. A transient failure (network, overload, allowance) stores nothing. The app does not retry in the same page load either.

## Global Constraints

- No new file under `api/` that becomes a function: 11 of 12 Hobby functions are in use (`api/sharePreview.test.ts`). The endpoint is a branch of `api/scale.ts`.
- Every AI call goes through `generateJson()` with a `responseSchema`, writes exactly one `gemini_logs` row, and passes `thinking: thinkingFor(<the task passed to modelFor>)` (`tests/unit/reasoningConfig.test.ts`).
- A prompt is built by a builder in `api/_lib/prompts.ts`, listed in `promptCatalog()`, and labelled in `src/lib/promptLabels.ts` (`tests/unit/promptCatalog.test.ts`).
- The server reads the recipe from the table, never from the request.
- English is the i18n key. Every new text needs German in `src/i18n/de/` (`src/i18n/i18n.test.ts`); "du", never "Sie".
- New migration ⇒ bump `EXPECTED_SCHEMA` in `api/_lib/systemCheck.ts` to `'0093'` (`api/_lib/systemCheck.test.ts`).
- Before the migration job runs, every read and write that names `step_uses` tolerates the column's absence (PGRST204/42703 naming `step_uses`), the way `yield_unit` and `sketch_ingredients` do.
- A failure of the mapping is never shown to the cook: no toast, no error text. Cook mode works as today.
- One release note in `src/lib/changelog.ts` (cook mode is user-visible); nothing for the admin side.
- Commits end with the session trailer given in the conversation; no model ids in commits.

## Review Focus

1. **A translation stored before steps travelled as an array** can have a different number of steps than the original. The mapping must then not be used: chips would belong to the wrong step. → Task 6, `usableStepUses` test "a shown step count that differs from the mapping's".
2. **A recipe edited after it was mapped** (an ingredient inserted in the middle shifts every index). The old mapping must be ignored at once, and a new one asked for on the next cook-mode open. → Task 6 (`usableStepUses` with another basis) and Task 7 e2e case 3.
3. **Amounts that AI scaling or the source wrote as fractions or with a comma** ("1 ½ EL", "1,5 kg") must halve correctly. → Task 1 tests, and Task 6 test "half of 1 ½ EL is ¾ EL".
4. **Offline, allowance used up, or a server error when cook mode opens**: no error appears, word matching is used, and there is no retry loop. → Task 7 e2e case 3 (500 answer) and the "asks once per page load" case.
5. **A linked account's recipe**: the viewer may map it, the row written is the owner's, and the allowance used is the viewer's. → Task 5 test "a linked account's recipe is mapped and stored".

---

## File structure

| File | Responsibility |
|---|---|
| `src/lib/recipeUtils.ts` (modify) | `scaleAmount()` understands `1/2`, `½`, `1 ½`, `1,5`; optional fraction output |
| `src/types.ts` (modify) | `CookShown`; `Recipe.step_uses` |
| `src/components/CookMode.tsx` (modify) | Takes what the recipe on screen shows (`shown`); later draws mapped chips and split ticks |
| `src/components/RecipeDetail.tsx`, `src/components/PublicRecipe.tsx` (modify) | Pass `shown` to cook mode |
| `shared/steps.ts` (create) | `splitSteps()` moved here from `api/_lib/translationGuard.ts` (re-exported there) |
| `shared/stepUses.ts` (create) | The stored shape, the fingerprint, validation of the model's answer, reading the jsonb |
| `supabase/migrations/0093_step_uses.sql` (create) | `recipes.step_uses jsonb`; `get_shared_recipe` returns it |
| `api/_lib/stepUses.ts` (create) | `mapStepUses()`: read, decide, call, validate, store |
| `api/scale.ts` (modify) | `action: 'steps'` branch → `handleSteps()` |
| `api/_lib/prompts.ts`, `responseSchemas.ts`, `schemas.ts`, `promptCatalog.ts` (modify) | Prompt builder, answer schema, request/result Zod, catalog entry |
| `api/_lib/collectionShare.ts` (modify) | `copyOfRecipe()` carries `step_uses` |
| `src/lib/stepUses.ts` (create) | Chips for a step, share labels, tick rules, "is this mapping usable" |
| `src/hooks/useStepUses.ts` (create) | Asks the server once per recipe version when cook mode opens; updates the store |
| `src/store/recipeStore.ts` (modify) | `setStepUses(id, value)`: local only, no write |

---

### Task 1: Amounts with fractions and decimal commas scale correctly

**Files:**
- Modify: `src/lib/recipeUtils.ts`
- Test: `src/lib/recipeUtils.test.ts`

**Interfaces:**
- Produces: `scaleAmount(amount: string, scale: number, style?: 'auto' | 'fractions'): string`. The default `'auto'` keeps the input's style: fractions stay fractions, a comma stays a comma, decimals stay decimals. `'fractions'` writes a common fraction wherever the result is one. All existing callers (RecipeDetail, PublicRecipe, shoppingMeals) keep calling with two arguments.

- [x] **Step 1: Write the failing tests** (add to the `scaleAmount` describe; the existing five stay unchanged)

```ts
it('scales a slash fraction and keeps it a fraction', () => {
  expect(scaleAmount('1/2 TL', 2)).toBe('1 TL');
  expect(scaleAmount('1/2 TL', 0.5)).toBe('¼ TL');
  expect(scaleAmount('3/4 cup', 2)).toBe('1 ½ cup');
});
it('scales unicode fractions and mixed numbers', () => {
  expect(scaleAmount('½ TL', 2)).toBe('1 TL');
  expect(scaleAmount('1 ½ cups', 2)).toBe('3 cups');
  expect(scaleAmount('1 ½ EL', 0.5)).toBe('¾ EL');
  expect(scaleAmount('1 1/2 EL', 0.5)).toBe('¾ EL');
});
it('keeps a decimal comma', () => {
  expect(scaleAmount('1,5 kg', 2)).toBe('3 kg');
  expect(scaleAmount('1,5 kg', 0.5)).toBe('0,75 kg');
});
it('scales both ends of a range', () => {
  expect(scaleAmount('2-3 Zehen', 2)).toBe('4-6 Zehen');
});
it('leaves an amount without a number alone', () => {
  expect(scaleAmount('eine Prise', 2)).toBe('eine Prise');
});
it('writes common fractions when asked', () => {
  expect(scaleAmount('1', 0.5, 'fractions')).toBe('½');
  expect(scaleAmount('2 Eier', 0.5, 'fractions')).toBe('1 Eier');
  expect(scaleAmount('300g', 0.5, 'fractions')).toBe('150g');
  expect(scaleAmount('1', 0.4, 'fractions')).toBe('0.4');
});
```

- [x] **Step 2: Run them and see them fail**

Run: `npx vitest run src/lib/recipeUtils.test.ts`
Expected: the new cases FAIL. For example, `'1/2 TL'` × 2 gives `'2/4 TL'`.

- [x] **Step 3: Implement**

Tokenise each number in the amount as one quantity:
- a mixed number `1 ½` or `1 1/2`;
- a fraction `a/b` or a unicode `½ ⅓ ⅔ ¼ ¾ ⅛`;
- a decimal with `.` or `,`.

Scale it, then write it back in the requested style. Fractions are written within 0.01 of n + {0, ⅛, ¼, ⅓, ½, ⅔, ¾}; anything else is a decimal trimmed as today. A range `a-b` is two numbers.

- [x] **Step 4: Run them and see them pass**

Run: `npx vitest run src/lib/recipeUtils.test.ts src/lib/shoppingMeals.test.ts`
Expected: PASS. The shopping basket tests still pass, because it calls `scaleAmount` with two arguments.

- [x] **Step 5: Commit**

```bash
git add src/lib/recipeUtils.ts src/lib/recipeUtils.test.ts
git commit -m "Scaling understands fractions, mixed numbers and decimal commas"
```

---

### Task 2: Cook mode shows the recipe as it is on screen

Today `RecipeDetail` hands cook mode the stored recipe plus the translation. That loses two things:
- the servings the recipe was scaled to (an AI-scaled list included);
- the °C/°F conversion of the steps.

`PublicRecipe` already hands over its display copy.

**Files:**
- Modify: `src/types.ts` (`CookShown`), `src/components/CookMode.tsx`, `src/components/RecipeDetail.tsx` (around the `<CookMode` at the end), `src/components/PublicRecipe.tsx` (`cookRecipe`)
- Test: `tests/e2e/cookMode.spec.ts`

**Interfaces:**
- Produces, in `src/types.ts` (Task 6's pure functions take it too, and `src/lib` does not import from components):
  ```ts
  export interface CookShown {
    title: string;
    ingredients: Ingredient[];   // as the table shows them: scaled, translated
    instructions: string;        // as the steps show them: translated, temperatures converted
  }
  ```
  and in `CookMode.tsx`: `interface Props { recipe: Recipe | null; isOpen: boolean; onClose: () => void; shown?: CookShown }`
  The `translation` prop goes. Without `shown`, cook mode uses `recipe` as stored.
- RecipeDetail passes `{ title: (typeof translation?.title === 'string' ? translation.title : null) || recipe.title, ingredients: displayIngredients, instructions: displayInstructions }`. Cook mode's header showed the untranslated title until now as well.
- PublicRecipe passes its `title`, `displayIngredients` and `instructions`, and its stored `recipe` as `recipe`.

- [x] **Step 1: Write the failing e2e test** in `tests/e2e/cookMode.spec.ts`

```ts
test('cook mode shows the amounts the recipe is scaled to', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installMockBackend(page);
  await page.route('**/rest/v1/recipes?*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([SOUP]) }));
  await page.goto('/');
  await page.locator('.recipe-card', { hasText: 'Kürbissuppe' }).getByText('Kürbissuppe').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Increase servings' }).click();   // 2 → 3
  await page.getByRole('dialog').getByRole('button', { name: 'Cook', exact: true }).click();
  await page.getByRole('button', { name: 'Go to step 2 of 3' }).click();
  await expect(page.getByRole('region', { name: 'For this step' }).getByRole('button')).toHaveText(['1200 mlGemüsebrühe']);
});
```

(SOUP has 2 servings, so one press makes 3, and 800 ml × 1.5 = 1200 ml. Step 2, "Mit Brühe aufgießen …", matches Gemüsebrühe by the compound rule.)

- [x] **Step 2: Run it and see it fail**

Run: `npx playwright test tests/e2e/cookMode.spec.ts --trace off`
Expected: the new case FAILS with `800 mlGemüsebrühe`.

- [x] **Step 3: Implement** the props above. Cook mode then reads `shown` everywhere it read `recipe` or `translation` for text, title included.

- [x] **Step 4: Run it and see it pass**

Run: `npx playwright test tests/e2e/cookMode.spec.ts tests/e2e/publicRecipe.spec.ts tests/e2e/translationFlow.spec.ts --trace off`
Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add src/components/CookMode.tsx src/components/RecipeDetail.tsx src/components/PublicRecipe.tsx tests/e2e/cookMode.spec.ts
git commit -m "Cook mode shows the servings, translation and temperatures on screen"
```

---

### Task 3: The step-use model, shared by server and app

**Files:**
- Create: `shared/steps.ts` (move `splitSteps` here; `api/_lib/translationGuard.ts` re-exports it, so its importers are unchanged)
- Create: `shared/stepUses.ts`
- Test: `tests/unit/stepUses.test.ts`

**Interfaces:**
- Produces, in `shared/stepUses.ts`:
  ```ts
  export const STEP_USES_VERSION = 1;          // part of the fingerprint: raising it re-maps every recipe
  export const MAX_STEP_USE_AMOUNT = 40;
  export type StepUseKind = 'all' | 'share' | 'amount' | 'rest' | 'some';
  export interface StepUse { i: number; use: StepUseKind; share?: number; amount?: string }
  /** recipes.step_uses. steps: one list per step (0-based ingredient indexes); null = no usable mapping. */
  export interface StoredStepUses { basis: string; steps: StepUse[][] | null }
  /** One entry of the model's answer, numbers 1-based as the prompt shows them. */
  export interface StepUseAnswer { step: number; ingredient: number; use: StepUseKind; share: number | null; amount: string | null }
  interface IngredientLike { amount?: string | null; name: string; group?: string | null }

  export function stepUsesBasis(ingredients: readonly IngredientLike[], instructions: string): string;
  export function stepUsesFromAnswer(answer: readonly StepUseAnswer[], stepCount: number, ingredientCount: number): StepUse[][] | null;
  export function readStoredStepUses(value: unknown): StoredStepUses | null;
  ```
- `stepUsesBasis` is an FNV-1a 32-bit hash, as 8 hex characters, of `JSON.stringify([STEP_USES_VERSION, ingredients.map(i => [i.amount ?? '', i.name, i.group ?? '']), splitSteps(instructions)])`. It is synchronous and the same in Node and the browser. `details` is left out: "gewürfelt" changing does not move anything.

- [ ] **Step 1: Write the failing tests**

```ts
describe('stepUsesBasis', () => {
  const ing = [{ amount: '100 g', name: 'Butter' }, { amount: '200 g', name: 'Mehl' }];
  it('is the same for the same text, blank lines between steps included', () => {
    expect(stepUsesBasis(ing, 'A\nB')).toBe(stepUsesBasis(ing, 'A\n\n B '));
  });
  it('changes when an amount, a step or the order of ingredients changes', () => {
    const base = stepUsesBasis(ing, 'A\nB');
    expect(stepUsesBasis([{ ...ing[0], amount: '150 g' }, ing[1]], 'A\nB')).not.toBe(base);
    expect(stepUsesBasis(ing, 'A\nC')).not.toBe(base);
    expect(stepUsesBasis([ing[1], ing[0]], 'A\nB')).not.toBe(base);
  });
  it('ignores details', () => {
    expect(stepUsesBasis([{ ...ing[0], details: 'weich' } as never, ing[1]], 'A')).toBe(stepUsesBasis(ing, 'A'));
  });
});

describe('stepUsesFromAnswer', () => {
  const a = (step: number, ingredient: number, use: StepUseKind, share: number | null = null, amount: string | null = null) => ({ step, ingredient, use, share, amount });
  it('turns 1-based numbers into one 0-based list per step', () => {
    expect(stepUsesFromAnswer([a(1, 1, 'share', 0.5), a(1, 2, 'all'), a(3, 1, 'rest')], 3, 2))
      .toEqual([[{ i: 0, use: 'share', share: 0.5 }, { i: 1, use: 'all' }], [], [{ i: 0, use: 'rest' }]]);
  });
  it('rejects a step or ingredient outside the lists', () => {
    expect(stepUsesFromAnswer([a(4, 1, 'all')], 3, 2)).toBeNull();
    expect(stepUsesFromAnswer([a(1, 3, 'all')], 3, 2)).toBeNull();
  });
  it('rejects the same ingredient twice in one step', () => {
    expect(stepUsesFromAnswer([a(1, 1, 'some'), a(1, 1, 'some')], 2, 1)).toBeNull();
  });
  it('rejects shares adding up to more than one, or a share outside (0, 1)', () => {
    expect(stepUsesFromAnswer([a(1, 1, 'share', 0.6), a(2, 1, 'share', 0.6)], 2, 1)).toBeNull();
    expect(stepUsesFromAnswer([a(1, 1, 'share', 1)], 2, 1)).toBeNull();
    expect(stepUsesFromAnswer([a(1, 1, 'share', null)], 2, 1)).toBeNull();
  });
  it('accepts a share that leaves something unused', () => {
    expect(stepUsesFromAnswer([a(1, 1, 'share', 0.5)], 2, 1)).toEqual([[{ i: 0, use: 'share', share: 0.5 }], []]);
  });
  it('rejects two rests, or a rest before another use of the same ingredient', () => {
    expect(stepUsesFromAnswer([a(1, 1, 'share', 0.5), a(2, 1, 'rest'), a(3, 1, 'rest')], 3, 1)).toBeNull();
    expect(stepUsesFromAnswer([a(1, 1, 'rest'), a(2, 1, 'share', 0.5)], 2, 1)).toBeNull();
  });
  it('rejects an empty or overlong amount', () => {
    expect(stepUsesFromAnswer([a(1, 1, 'amount', null, '')], 2, 1)).toBeNull();
    expect(stepUsesFromAnswer([a(1, 1, 'amount', null, 'x'.repeat(41))], 2, 1)).toBeNull();
  });
  it('turns "all" into "some" for an ingredient that another step also uses', () => {
    expect(stepUsesFromAnswer([a(1, 1, 'all'), a(3, 1, 'all')], 3, 1))
      .toEqual([[{ i: 0, use: 'some' }], [], [{ i: 0, use: 'some' }]]);
  });
});

describe('readStoredStepUses', () => {
  it('reads what the server stores and nothing else', () => {
    expect(readStoredStepUses({ basis: 'ab12cd34', steps: null })).toEqual({ basis: 'ab12cd34', steps: null });
    expect(readStoredStepUses({ basis: 'ab12cd34', steps: [[{ i: 0, use: 'all' }]] })).not.toBeNull();
    expect(readStoredStepUses(null)).toBeNull();
    expect(readStoredStepUses({ steps: [] })).toBeNull();
    expect(readStoredStepUses({ basis: 'x', steps: [[{ i: 'a', use: 'all' }]] })).toBeNull();
    expect(readStoredStepUses({ basis: 'x', steps: [[{ i: 0, use: 'most' }]] })).toBeNull();
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/unit/stepUses.test.ts`
Expected: FAIL (the module does not exist).

- [ ] **Step 3: Implement** `shared/steps.ts` and `shared/stepUses.ts` with the interfaces above.

In `stepUsesFromAnswer`, "all" becomes "some" (last test) *before* the share/rest checks. A "share" keeps `share` and an "amount" keeps the trimmed `amount`; every other kind keeps neither.

- [ ] **Step 4: Run them and see them pass**

Run: `npx vitest run tests/unit/stepUses.test.ts api/translate.test.ts`
Expected: PASS. `translate.test.ts` still passes, so the re-export works.

- [ ] **Step 5: Commit**

```bash
git add shared/steps.ts shared/stepUses.ts api/_lib/translationGuard.ts tests/unit/stepUses.test.ts
git commit -m "Shared model for each step's use of an ingredient"
```

---

### Task 4: The column, the public page's copy, and copies on share

**Files:**
- Create: `supabase/migrations/0093_step_uses.sql`
- Create: `supabase/tests/step_uses.test.sql`
- Modify: `api/_lib/systemCheck.ts` (`EXPECTED_SCHEMA = '0093'`), `src/types.ts` (`Recipe.step_uses?: StoredStepUses | null`, imported from `shared/stepUses`), `api/_lib/collectionShare.ts` (`copyOfRecipe`)
- Test: `api/_lib/collectionShare.test.ts`

**Interfaces:**
- Produces: `recipes.step_uses jsonb` (null: not mapped yet). `get_shared_recipe(uuid)` returns `step_uses` as its **last** column.

- [ ] **Step 1: Write the failing tests**

pgTAP (`supabase/tests/step_uses.test.sql`, `plan(3)`):
- `has_column('public', 'recipes', 'step_uses', ...)`;
- that `get_shared_recipe(<token>)` returns the stored `step_uses` for a recipe with a share token;
- that `anon` still reads no row of `recipes` directly (zero rows, not a permission error; see CLAUDE.md on public share links).

Vitest, in `collectionShare.test.ts`: `copyOfRecipe({ ...original, step_uses: { basis: 'ab12cd34', steps: null } }, 'u2')` includes `step_uses` unchanged, and a recipe without it yields no `step_uses` key.

- [ ] **Step 2: Run them and see them fail**

Run: `npx supabase test db` and `npx vitest run api/_lib/collectionShare.test.ts api/_lib/systemCheck.test.ts`
Expected: the new pgTAP file and the copy test FAIL. `systemCheck.test.ts` FAILS once the migration file exists and `EXPECTED_SCHEMA` is not yet bumped.

- [ ] **Step 3: Implement**

The migration:
- `alter table public.recipes add column if not exists step_uses jsonb;`
- a comment on the column naming its shape and that the server writes it;
- `drop function` + `create function public.get_shared_recipe`: copied from `0088_recipe_yield_unit.sql` with `step_uses jsonb` added as the last column, and the same `revoke`/`grant`.

`copyOfRecipe`: add `...(original.step_uses && typeof original.step_uses === 'object' ? { step_uses: original.step_uses } : {})`. The copy has the same text, so the same fingerprint, and needs no new call. `api/share.ts` uses the same `copyOfRecipe`.

- [ ] **Step 4: Run them and see them pass**

Run: `npx supabase migration up --local && npx supabase test db && npx vitest run api/_lib/collectionShare.test.ts api/_lib/systemCheck.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0093_step_uses.sql supabase/tests/step_uses.test.sql api/_lib/systemCheck.ts src/types.ts api/_lib/collectionShare.ts api/_lib/collectionShare.test.ts
git commit -m "recipes.step_uses, on the public page and on shared copies (0093)"
```

---

### Task 5: The server maps a recipe's steps (`POST /api/scale` with `action: 'steps'`)

**Files:**
- Create: `api/_lib/stepUses.ts`
- Modify: `api/scale.ts` (branch at the top, next to `ask`), `api/_lib/prompts.ts`, `api/_lib/responseSchemas.ts`, `api/_lib/schemas.ts`, `api/_lib/promptCatalog.ts`, `src/lib/promptLabels.ts`, `src/lib/usageLabels.ts`, `src/i18n/de/admin.ts` (German for the two labels)
- Test: `api/scaleSteps.test.ts` (same mocks as `api/scaleAsk.test.ts`; the prompt's own test is a `describe('stepUsesPrompt')` in the same file)

**Interfaces:**
- Consumes: `stepUsesBasis`, `stepUsesFromAnswer`, `readStoredStepUses`, `StoredStepUses` (Task 3); `splitSteps` (`shared/steps.ts`).
- Produces:
  - `stepUsesPrompt(ingredients: string[], steps: string[]): string` in `prompts.ts`. Each ingredient line is `amount name` plus ` (part: <group>)` when it has one; the builder numbers both lists from 1.
  - `stepUsesResponseSchema` in `responseSchemas.ts`: an OBJECT `{ uses: ARRAY of OBJECT { step: INTEGER, ingredient: INTEGER, use: STRING enum [all, share, amount, rest, some], share: NUMBER nullable, amount: STRING nullable } }`, every property required.
  - `stepUsesRequestSchema = z.object({ action: z.literal('steps'), recipeId: z.string().uuid() })` and `stepUsesResultSchema` (Zod mirror of the response schema) in `schemas.ts`.
  - `STEP_USES_COLUMNS = 'id, ingredients, instructions, step_uses'` and `mapStepUses(supabase, userId, recipeId): Promise<{ status: number; body: { stepUses?: StoredStepUses; cached?: boolean; error?: string } }>` in `api/_lib/stepUses.ts`.
  - The HTTP answer: `200 { stepUses, cached }`, `401`, `403`, `404`, `429`, `503` (column missing before the migration job), or the `describeGeminiError` status.

**The prompt** (`STEP_USES_TEMPLATE`, exact wording; the builder appends the two numbered lists under `Ingredients:` and `Steps:`):

```
You are given a recipe's ingredient list and its steps, both numbered. For each step, say which ingredients from the list the step itself uses, and how much of each.

Return {"uses": [...]}, one entry for each ingredient a step uses:
- "step" is the step's number and "ingredient" the ingredient's number, as given below.
- "use" is one of:
  - "all": the step uses the whole amount. The usual case: an ingredient used in only one step is "all", whatever the step says about it.
  - "share": the step says which fraction, e.g. "die Hälfte", "half", "ein Drittel". Put it in "share" as a number between 0 and 1 (0.5, 0.33).
  - "amount": the step names a quantity for part of it, e.g. "2 EL davon", "1 cup of the stock". Put that quantity in "amount", as the step writes it.
  - "rest": the step uses what is left, e.g. "den Rest", "die restliche Milch", "the remaining oil".
  - "some": the step uses part of it without saying how much, and another step uses it too, e.g. "mit Salz abschmecken" when salt went in earlier.
- "share" is null unless "use" is "share"; "amount" is null unless "use" is "amount".

Rules:
- List an ingredient only where the step adds, mixes, cooks or handles it as itself. A step that works with something made earlier lists nothing for it: "Den Teig ausrollen", "Die Hälfte der Füllung daraufstreichen" and "den restlichen Teig" are about the dough and the filling, not about their ingredients.
- An ingredient that two or more steps use is never "all".
- The shares of one ingredient add up to at most 1. "rest" is only in the last step that uses the ingredient.
- When unsure whether a step uses an ingredient, leave it out. Never add an ingredient that is not in the list.
- A step may use no ingredient at all.
```

**What `mapStepUses` does, in order:**
1. `userCanReadRecipe` → otherwise 403.
2. Read `STEP_USES_COLUMNS`. A missing-column error naming `step_uses` → 503. No row → 404.
3. `basis = stepUsesBasis(recipe.ingredients, recipe.instructions)`. If `readStoredStepUses(recipe.step_uses)?.basis === basis`, return it with `cached: true`. No allowance is used.
4. If `splitSteps(instructions).length < 2` or there are no ingredients, store `{ basis, steps: null }` without any AI call.
5. `checkRateLimit` → 429 when refused. Nothing is stored.
6. `generateJson(client, modelFor(settings, 'tag'), stepUsesPrompt(...), { supabase, endpoint: 'step-uses', userId }, { responseSchema: stepUsesResponseSchema, thinking: thinkingFor('tag') })`.
7. `stepUsesResultSchema.safeParse`, then `stepUsesFromAnswer`. A failure of either means `steps: null`.
8. `update recipes set step_uses = { basis, steps } where id = recipeId` (service key). Return `200 { stepUses, cached: false }`.

- [ ] **Step 1: Write the failing tests** (`api/scaleSteps.test.ts`)

```ts
it('401 without a session, 403 for a recipe the caller cannot read');
it('returns a stored mapping for the current text without an AI call or allowance', async () => {
  // recipe row with step_uses: { basis: stepUsesBasis(ING, STEPS), steps: [[...], [...]] }
  // expect 200 { cached: true }, generateJson not called, checkRateLimit not called
});
it('maps a recipe, on the tag model with reasoning lowered, and stores 0-based uses', async () => {
  // generateJson resolves { uses: [ {step:1, ingredient:1, use:'share', share:0.5, amount:null},
  //                                  {step:2, ingredient:1, use:'rest',  share:null, amount:null} ] }
  // expect generateJson called with model = settings.task_models.tag, endpoint 'step-uses', thinking false
  // expect update called with { step_uses: { basis: <basis>, steps: [[{ i:0, use:'share', share:0.5 }], [{ i:0, use:'rest' }]] } }
});
it('stores "no mapping" for an answer that does not fit the recipe', async () => {
  // answer names ingredient 9 of 2 → update with { step_uses: { basis, steps: null } }, status 200
});
it('asks nothing for a one-step recipe', async () => {
  // instructions 'Alles verrühren.' → no generateJson, stored steps: null
});
it('429 when the allowance is used up, and stores nothing');
it('503 while the column is missing, before the migration job');
it("a linked account's recipe is mapped and stored", async () => {
  // userCanReadRecipe true for a recipe whose user_id is another user → update on that id; checkRateLimit called with the caller's id
});
```

In `describe('stepUsesPrompt')`: `stepUsesPrompt(['100 g Butter (part: Teig)'], ['Butter schmelzen.', 'Verteilen.'])` contains `'1. 100 g Butter (part: Teig)'`, `'2. Verteilen.'` and `'Die Hälfte der Füllung daraufstreichen'`. The last one pins the rule about things made earlier.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run api/scaleSteps.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces and steps above, plus:
- the catalog entry `{ id: 'step-uses', endpoints: ['step-uses'], runs: [run('tag')], text: stepUsesPrompt([slot('the ingredients, each with its amount and its part')], [slot('the steps')]) }`;
- in `promptLabels.ts`: `'step-uses': { title: msg('Each step\'s share of an ingredient'), when: msg('The first time cook mode opens for a recipe, or after its steps or ingredients changed.') }`;
- in `usageLabels.ts`: `'step-uses': msg('Cook mode: what each step uses')`;
- German for all three in `src/i18n/de/admin.ts`.

- [ ] **Step 4: Run them and see them pass**

Run: `npx vitest run api/scaleSteps.test.ts api/scaleAsk.test.ts api/scale.test.ts tests/unit/promptCatalog.test.ts tests/unit/reasoningConfig.test.ts tests/unit/responseSchemas.test.ts api/sharePreview.test.ts src/i18n/i18n.test.ts`
Expected: PASS. The last-but-one confirms there are still 11 functions.

- [ ] **Step 5: Commit**

```bash
git add api/_lib/stepUses.ts api/scale.ts api/_lib/prompts.ts api/_lib/responseSchemas.ts api/_lib/schemas.ts api/_lib/promptCatalog.ts src/lib/promptLabels.ts src/lib/usageLabels.ts src/i18n/de/admin.ts api/scaleSteps.test.ts
git commit -m "Server maps which ingredients each step uses, and how much"
```

---

### Task 6: Chips, share labels and ticks (pure functions), the store and the hook

**Files:**
- Create: `src/lib/stepUses.ts`, `src/lib/stepUses.test.ts`
- Create: `src/hooks/useStepUses.ts`, `src/hooks/useStepUses.test.ts`
- Modify: `src/store/recipeStore.ts` (`setStepUses`), `src/i18n/de/recipe.ts`

**Interfaces:**
- Consumes: `StoredStepUses`, `StepUse`, `stepUsesBasis`, `readStoredStepUses` (Task 3); `scaleAmount(…, 'fractions')` (Task 1); `CookShown` from `@/types` (Task 2).
- Adds to `CookShown`: `scale: number` (shown servings ÷ the recipe's own; 1 when not scaled) and `translated: boolean`. RecipeDetail passes its `scale` and `!!translation`; PublicRecipe its `scale` and `!!active`. Cook mode gets `canMapSteps?: boolean` (default `false`) in Task 7.
- Produces, in `src/lib/stepUses.ts`:
  ```ts
  export interface StepChip { index: number; amount: string; name: string; note: string; tickKey: string }
  export function usableStepUses(recipe: Pick<Recipe, 'ingredients' | 'instructions' | 'step_uses'>, shownStepCount: number, shownIngredientCount: number): StepUse[][] | null;
  export function chipsForStep(step: number, uses: StepUse[][], shown: CookShown): StepChip[];
  export function shareLabel(share: number): string;              // ½ ⅓ ⅔ ¼ ¾ ⅛, else "40 %"
  export function isSplit(i: number, uses: StepUse[][] | null): boolean;   // more than one use, or one that is not 'all'
  export function isRowDone(ticks: ReadonlySet<string>, i: number, uses: StepUse[][] | null): boolean;
  export function toggleRow(ticks: ReadonlySet<string>, i: number, uses: StepUse[][] | null): Set<string>;
  export function toggleChip(ticks: ReadonlySet<string>, chip: StepChip, uses: StepUse[][] | null): Set<string>;
  ```
  - Tick keys: `"<i>"` for a whole ingredient, `"<i>@<step>"` for one use of a split one.
  - A split row is done when `"<i>"` is ticked or every one of its uses is ticked. Ticking the row ticks it whole; unticking it clears the row and all its uses. Unticking one use of a whole-ticked row leaves its other uses ticked.
  - A chip of an ingredient that is not split uses `"<i>"`, as cook mode does today.
- Notes: `t('{share} of {total}')`, `t('of {total}')`, `t('rest of {total}')`, `t('part of {total}')`, `t('the rest')`, `t('some')`. German: `'{share} von {total}'`, `'von {total}'`, `'Rest von {total}'`, `'Teil von {total}'`, `'der Rest'`, `'etwas'`.
- In `recipeStore.ts`: `setStepUses: (id: string, value: StoredStepUses) => void`. It changes only the local list and never writes, since the server already did.
- In `useStepUses.ts`: `useStepUses(recipe: Recipe | null, active: boolean): StoredStepUses | null`.
  - It returns the recipe's stored value.
  - When `active` and the stored basis is not the current one, it POSTs `/api/scale` `{ action: 'steps', recipeId }` through `apiFetch`, at most once per `recipe.id + basis` per page load (a module-level `Set`).
  - On 200 it calls `setStepUses` and returns the new value. On any failure it returns what was stored, and nothing is shown.

**Chip rules** (`chipsForStep`, `shown.ingredients[i].amount` = total T, `shown.scale` = s):

| use | amount on the chip | note |
|---|---|---|
| all | T | — |
| share x | `scaleAmount(T, x, 'fractions')`, or `''` if T has no number | `{share} of {total}`; just `{share}` if T is empty |
| amount a | `scaleAmount(a, s)`; `''` when `shown.translated` | `of {total}`; `part of {total}` when translated |
| rest | when every other use of i is a share: `scaleAmount(T, 1 − Σshares, 'fractions')`; else `''` | `rest of {total}`; `the rest` if T is empty |
| some | `''` | `part of {total}`; `some` if T is empty |

- [ ] **Step 1: Write the failing tests** (`src/lib/stepUses.test.ts`)

```ts
const shown = (amounts: string[], over: Partial<CookShown> = {}): CookShown => ({
  title: 'K', instructions: 'A\nB\nC', scale: 1, translated: false,
  ingredients: amounts.map((amount, n) => ({ amount, name: ['Butter', 'Mehl', 'Sahne'][n], details: '' })), ...over,
});
const ING = [{ amount: '100 g', name: 'Butter', details: '' }, { amount: '200 g', name: 'Mehl', details: '' }, { amount: '200 ml', name: 'Sahne', details: '' }];
const USES: StepUse[][] = [[{ i: 0, use: 'share', share: 0.5 }, { i: 1, use: 'all' }], [{ i: 2, use: 'amount', amount: '2 EL' }], [{ i: 0, use: 'rest' }]];

it('half of the butter, and the flour whole', () => {
  expect(chipsForStep(0, USES, shown(['100 g', '200 g', '200 ml']))).toEqual([
    { index: 0, amount: '50 g', name: 'Butter', note: '½ of 100 g', tickKey: '0@0' },
    { index: 1, amount: '200 g', name: 'Mehl', note: '', tickKey: '1' },
  ]);
});
it('the rest after a half is the other half', () => {
  expect(chipsForStep(2, USES, shown(['100 g', '200 g', '200 ml']))[0]).toMatchObject({ amount: '50 g', note: 'rest of 100 g', tickKey: '0@2' });
});
it('scaled to twice the servings', () => {
  expect(chipsForStep(0, USES, shown(['200 g', '400 g', '400 ml'], { scale: 2 }))[0]).toMatchObject({ amount: '100 g', note: '½ of 200 g' });
  expect(chipsForStep(1, USES, shown(['200 g', '400 g', '400 ml'], { scale: 2 }))[0]).toMatchObject({ amount: '4 EL', note: 'of 400 ml' });
});
it('a stated amount is not shown in a translation', () => {
  expect(chipsForStep(1, USES, shown(['100 g', '200 g', '200 ml'], { translated: true }))[0]).toMatchObject({ amount: '', note: 'part of 200 ml' });
});
it('half of 1 ½ EL is ¾ EL', () => {
  expect(chipsForStep(0, USES, shown(['1 ½ EL', '200 g', '200 ml']))[0]).toMatchObject({ amount: '¾ EL' });
});
it('an ingredient without an amount', () => {
  expect(chipsForStep(0, USES, shown(['', '200 g', '200 ml']))[0]).toMatchObject({ amount: '', note: '½' });
});
it('usableStepUses: only for the current text and the same counts', () => {
  const recipe = { ingredients: ING, instructions: 'A\nB\nC', step_uses: { basis: stepUsesBasis(ING, 'A\nB\nC'), steps: USES } };
  expect(usableStepUses(recipe, 3, 3)).toBe(USES);
  expect(usableStepUses({ ...recipe, instructions: 'A\nB\nD' }, 3, 3)).toBeNull();       // edited since
  expect(usableStepUses(recipe, 2, 3)).toBeNull();                                      // a shown step count that differs from the mapping's
  expect(usableStepUses(recipe, 3, 4)).toBeNull();
  expect(usableStepUses({ ...recipe, step_uses: { basis: recipe.step_uses.basis, steps: null } }, 3, 3)).toBeNull();
});
it('ticks: a split row is done only when every part is', () => {
  let ticks = toggleChip(new Set(), { tickKey: '0@0' } as StepChip, USES);
  expect(isRowDone(ticks, 0, USES)).toBe(false);
  ticks = toggleChip(ticks, { tickKey: '0@2' } as StepChip, USES);
  expect(isRowDone(ticks, 0, USES)).toBe(true);
});
it('ticks: ticking the row marks every part, unticking one part keeps the others', () => {
  const whole = toggleRow(new Set(), 0, USES);
  expect(isRowDone(whole, 0, USES)).toBe(true);
  const one = toggleChip(whole, { tickKey: '0@0' } as StepChip, USES);
  expect([...one].sort()).toEqual(['0@2']);
});
it('shareLabel', () => {
  expect([0.5, 1 / 3, 0.25, 0.75, 2 / 3, 0.4].map(shareLabel)).toEqual(['½', '⅓', '¼', '¾', '⅔', '40 %']);
});
```

`useStepUses.test.ts`, with `apiFetch` mocked:
- it posts once for a recipe without a mapping and calls `setStepUses` with the answer;
- it does not post for a recipe whose stored basis is current;
- it does not post while `active` is false;
- it does not post a second time for the same recipe and basis after a failure.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/lib/stepUses.test.ts src/hooks/useStepUses.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above. Add the German texts to `src/i18n/de/recipe.ts`.

- [ ] **Step 4: Run them and see them pass**

Run: `npx vitest run src/lib/stepUses.test.ts src/hooks/useStepUses.test.ts src/store/recipeStore.test.ts src/i18n/i18n.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/stepUses.ts src/lib/stepUses.test.ts src/hooks/useStepUses.ts src/hooks/useStepUses.test.ts src/store/recipeStore.ts src/i18n/de/recipe.ts
git commit -m "Step chips with shares, split ticks, and asking once per recipe version"
```

---

### Task 7: Cook mode uses the mapping

**Files:**
- Modify: `src/components/CookMode.tsx`, `src/components/RecipeDetail.tsx` (`canMapSteps` = signed in, always true inside the app)
- Test: `tests/e2e/cookModeShares.spec.ts` (create)

**Interfaces:**
- Consumes: `useStepUses` (call it before the `if (!recipe) return null` guard, rules of hooks), `usableStepUses`, `chipsForStep`, `isRowDone`, `toggleRow`, `toggleChip` (Task 6).
- `checkedIngredients` becomes `Set<string>` of tick keys.
- With a usable mapping:
  - the chips under the step come from `chipsForStep`;
  - the note is drawn after the name, in the same muted style as the part (`text-white/45`, `· <note>`);
  - `partOnChip` stays.
- Without one, the chips are today's word-matched ones (`ingredientsInStep`), each with tick key `"<i>"`.
- In the full list, a row is struck through when `isRowDone`, and tapping a row calls `toggleRow`. The "{done} of {total} done" count counts rows that are done.
- `PublicRecipe` passes `canMapSteps={false}`. A guest never causes a call, but sees a mapping the owner's cooking stored, through `get_shared_recipe`.

- [ ] **Step 1: Write the failing e2e tests**

The fixture, a recipe with 2 servings:

```ts
const CAKE = {
  ...MOCK_RECIPES[0], id: 'recipe-cake', title: 'Apfelkuchen', tags: [],
  ingredients: [
    { amount: '100 g', name: 'Butter', details: '' },
    { amount: '200 g', name: 'Mehl', details: '' },
    { amount: '2', name: 'Äpfel', details: '' },
  ],
  instructions: 'Die Hälfte der Butter schmelzen und mit dem Mehl verrühren.\nÄpfel schneiden.\nDie restliche Butter in Flöckchen darauf verteilen.',
};
const MAPPED = { basis: stepUsesBasis(CAKE.ingredients, CAKE.instructions), steps: [[{ i: 0, use: 'share', share: 0.5 }, { i: 1, use: 'all' }], [{ i: 2, use: 'all' }], [{ i: 0, use: 'rest' }]] };
```

Cases:
1. **"a stored mapping shows each step's share, and the butter is done only when both halves are"**
   - Serve `{ ...CAKE, step_uses: MAPPED }`.
   - Step 1 chips: `['50 gButter· ½ of 100 g', '200 gMehl']`. Step 3: `['50 gButter· rest of 100 g']`.
   - No request to `/api/scale` is made.
   - Ticking Butter on step 1 does not strike Butter in the list; ticking it on step 3 does.
2. **"without a mapping cook mode asks once, then shows the shares"**
   - Serve `CAKE`. Answer `POST **/api/scale` with `{ stepUses: MAPPED, cached: false }` and record its bodies.
   - Step 1 shows `'50 gButter· ½ of 100 g'`.
   - Close and reopen cook mode: still exactly one request, body `{ action: 'steps', recipeId: 'recipe-cake' }`.
3. **"an out-of-date mapping and a failing server leave today's chips and say nothing"**
   - Serve `{ ...CAKE, step_uses: { ...MAPPED, basis: '00000000' } }` and answer `/api/scale` with 500.
   - Step 1 chips are the word-matched `['100 gButter', '200 gMehl']`.
   - No element with `role="alert"` or a notification appears.
4. **"scaled to four servings, half the butter is 100 g"**
   - With `step_uses: MAPPED`, press Increase servings twice (2 → 4).
   - Step 1 shows `'100 gButter· ½ of 200 g'`.
5. **"in German"**
   - Run case 1 with `locale: 'de-DE'`.
   - The notes read `'½ von 100 g'` and `'Rest von 100 g'`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx playwright test tests/e2e/cookModeShares.spec.ts --trace off`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above.

- [ ] **Step 4: Run them and see them pass**

Run: `npx playwright test tests/e2e/cookModeShares.spec.ts tests/e2e/cookMode.spec.ts tests/e2e/ingredientParts.spec.ts tests/e2e/publicRecipe.spec.ts tests/e2e/a11y.spec.ts --trace off`
Expected: PASS. `ingredientParts.spec.ts` covers the part labels on chips, which must still work with and without a mapping.

- [ ] **Step 5: Commit**

```bash
git add src/components/CookMode.tsx src/components/RecipeDetail.tsx src/components/PublicRecipe.tsx tests/e2e/cookModeShares.spec.ts
git commit -m "Cook mode shows each step's share of an ingredient"
```

---

### Task 8: Release note, documentation, full run

**Files:**
- Modify: `src/lib/changelog.ts` (new entry, `id` one more than the newest, `date` = the day it ships), `src/i18n/de/admin.ts` (its German), `CLAUDE.md`, `future_improvements.md`

- [ ] **Step 1: Release note**

Title: "Cook mode knows what each step uses" / "Der Kochmodus weiß, was jeder Schritt braucht". Points:
- Where a recipe splits an ingredient ("half of the butter … the rest"), each step shows its part, e.g. "50 g Butter · ½ of 100 g".
- A split ingredient is ticked off only when every part of it is.
- Cook mode now shows the servings you chose, and converted temperatures.

- [ ] **Step 2: CLAUDE.md**
  - A new bullet under Key Patterns, "Each step's share of an ingredient (migration 0093)", covering:
    - the shape and the fingerprint;
    - made when cook mode opens, on the tag model, logged as `step-uses`, one unit of the cook's allowance;
    - `steps: null` means no mapping;
    - the fallback to word matching;
    - the guest page reads it but never asks;
    - the test files.
  - Amend the `CookMode` bullet: it takes `shown`, and why.
  - Amend the `scaleAmount` mentions: fractions and decimal commas.
  - Add `step-uses` to the list of side calls on the tag model.

- [ ] **Step 3: future_improvements.md**

Replace the section "Cook mode shows each step's share of an ingredient" with one line pointing to the CLAUDE.md bullet. Keep "Not decided" only where this plan left something open: nothing, as of this plan.

- [ ] **Step 4: Full run**

Run: `npm run build && npm run lint && npm run test && npm run test:e2e && npx supabase test db`
Expected: everything passes.

- [ ] **Step 5: Commit, push, PR** (only when the user asks for the PR)

```bash
git add src/lib/changelog.ts src/i18n/de/admin.ts CLAUDE.md future_improvements.md
git commit -m "Release note and documentation for each step's share of an ingredient"
```

---

## After merging

- The migration job applies 0093. Until then, `/api/scale` `action: 'steps'` answers 503 and cook mode uses word matching.
- No backfill. Each recipe is mapped the first time someone opens cook mode on it. The recipes with splits listed above are the ones to try first:
  - Marmorkuchen ("restlichen Teig" must show nothing);
  - Auberginen in Chili-Knoblauch-Soße ("das restliche Öl");
  - Marry Me Chicken ("remaining 2 Tbsp");
  - Pfitzauf ("die restliche Milch").
- Not verified by any test: how well the model reads real German steps. The first real cook-mode opens are that test. `gemini_logs` rows with endpoint `step-uses` show each answer.
