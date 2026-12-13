# Copy a recipe for an AI chat — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An entry in the recipe's ⋯ menu that copies the recipe, as shown, as plain text to paste into a Claude chat.

**Architecture:** A pure function `recipeForChat()` turns what `RecipeDetail` already shows (`displayIngredients`, `displayInstructions`, `scaledServings`, the translation's title and description, `notesValue`) into text in the app's language. The menu entry calls it at click time and writes the result with `navigator.clipboard.writeText`. No server, no AI call.

**Tech Stack:** React, `sonner` toasts, `src/i18n` (`t`), Vitest, Playwright.

**Spec:** `docs/design/2026-12-13-recipe-for-ai-chat.md`

## Global Constraints

- Menu label "Copy for an AI chat" / „Für KI-Chat kopieren“, directly under *Print or save as PDF*, for every reader (a connected account's recipe too).
- Success toast "Copied. Paste it into your AI chat." / „Kopiert. Füge es in deinen KI-Chat ein.“
- The text is the recipe as shown: scaled servings and amounts, the shown translation, °C/°F as converted.
- Plain text: a line per heading, "- " before each ingredient, "1." before each step. No Markdown tables, no `#`, no `**`.
- Left out: nutrition, pictures, tags.
- Every new English key has German in `src/i18n/de/recipe.ts`; German uses "du".
- Release note: id `2027-01-27`, date `2026-12-13`, German in `src/i18n/de/admin.ts`.

## Review Focus

1. A recipe with no servings stored → no yield line at all (never "Serves 0"). Test in Task 1.
2. An ingredient with no amount or no details → no stray ", " or leading space. Test in Task 1.
3. Instructions with blank lines, `\r\n` or a "Step 2:" prefix → one numbered line per step, no empty steps, no "2. Step 2:". Test in Task 1.
4. The clipboard refuses (permission denied, no `navigator.clipboard`) → an error toast, never silence. Test in Task 2.
5. Notes that are only whitespace → no notes section. Test in Task 1.

---

### Task 1: `recipeForChat()`

**Files:**
- Create: `src/lib/recipeForChat.ts`
- Create: `src/lib/recipeForChat.test.ts`
- Modify: `src/i18n/de/recipe.ts`

**Interfaces:**
- Consumes: `yieldText(count, unit)` (`src/lib/yieldUnits.ts`), `cookTimePrintLabel({ tags })` (`src/lib/cookLabel.ts`), `ingredientSections` / `sectionHeading` (`src/lib/ingredientGroups.ts`), `t` from `@/i18n`.
- Produces:
  ```ts
  export interface ChatRecipe {
    title: string;
    description?: string | null;
    /** Servings as shown; null or 0 when the recipe has none. */
    servings?: number | null;
    yieldUnit?: unknown;
    prepMins?: number | null;
    cookMins?: number | null;
    tags?: readonly string[] | null;
    ingredients: readonly Ingredient[];
    instructions: string;
    notes?: string | null;
    sourceName?: string | null;
    sourceUrl?: string | null;
  }
  export function recipeForChat(recipe: ChatRecipe): string
  ```

The text, in this order, blocks separated by one blank line:
1. The note (new key): "I'm cooking this recipe right now and my hands are full. Please keep your answers short and easy to follow when read aloud, without tables. If it matters, ask me which step I'm at. Here is the recipe:" — German: „Ich koche gerade dieses Rezept und habe die Hände voll. Antworte bitte kurz und so, dass man es gut vorlesen kann, ohne Tabellen. Wenn es darauf ankommt, frag mich, bei welchem Schritt ich bin. Hier ist das Rezept:“
2. Title; description on the next line if any; then one line `yieldText · Prep n min · <cookTimePrintLabel> n min`, each part only if present (same keys as `RecipePrintSheet`).
3. `t('Ingredients')`, then per section of `ingredientSections()`: its `sectionHeading(…, t('Other ingredients'))` line when not empty, then `- <amount> <name>, <details>` with absent parts left out.
4. `t('Instructions')`, then `1. …` per step: split on line breaks, trimmed, empty dropped, a leading `step N[.:)]` removed (the regex `StepList` uses).
5. `t('Notes')` and the notes, if any non-blank text.
6. `t('Source: {source}', …)` with the URL after " — " when both exist (as on the print sheet).

- [ ] **Step 1: Write the failing tests** in `src/lib/recipeForChat.test.ts` (reset the language in `afterEach` like `yieldUnits.test.ts`):
  - `starts with the note to the assistant` — `text.startsWith("I'm cooking this recipe right now")`.
  - `carries the recipe as given` — pizza at 3 servings with `450g flour, type 00`: contains `'Serves 3'`, `'- 450g flour, type 00'`, `'1. Prepare dough.'`; tags `['Baking']` and cookMins 12 → contains `'Bake 12 min'`.
  - `groups ingredients by part` — two `group`s plus one without → lines `Dough`, `Sauce`, `Other ingredients` in order.
  - `numbers steps once` — instructions `'Step 1: Knead.\r\n\r\nStep 2: Rest.'` → contains `'1. Knead.'` and `'2. Rest.'`, not `'Step'`.
  - `leaves out what is missing` — servings null, ingredient `{ amount: '', name: 'salt', details: '' }`, notes `'  '`: no `'Serves'`, line is exactly `'- salt'`, no `'Notes'`.
  - `has no Markdown` — no `'|'`, `'#'`, `'**'`.
  - `writes the source` — name and url → `'Source: Chefkoch — https://www.chefkoch.de/x'`.
  - `speaks German` — `setLanguagePreference('de')`: starts with `'Ich koche gerade'`, contains `'Zutaten'`, `'Zubereitung'`.
- [ ] **Step 2: Run** `npx vitest run src/lib/recipeForChat.test.ts` — expect FAIL (module not found).
- [ ] **Step 3: Implement** `recipeForChat` and add the note's German to `src/i18n/de/recipe.ts`.
- [ ] **Step 4: Run** `npx vitest run src/lib/recipeForChat.test.ts src/i18n/i18n.test.ts` — expect PASS.
- [ ] **Step 5: Commit** — "Recipe as text for an AI chat".

### Task 2: The menu entry, release note and docs

**Files:**
- Modify: `src/components/RecipeDetail.tsx` (menu entry after *Print or save as PDF*, ~line 742)
- Modify: `src/i18n/de/recipe.ts`, `src/lib/changelog.ts`, `src/i18n/de/admin.ts`, `CLAUDE.md`
- Create: `tests/e2e/recipeForChat.spec.ts`

**Interfaces:**
- Consumes: `recipeForChat(recipe: ChatRecipe): string` from Task 1.
- Produces: nothing for later tasks.

The entry: icon `ClipboardCopy` (lucide), label `t('Copy for an AI chat')`, outside every `!isLinked` block. On click: close the menu, build `ChatRecipe` from `translation?.title ?? recipe.title`, `translation?.description ?? recipe.description`, `recipe.servings ? scaledServings : null`, `recipe.yield_unit`, `prep_time_mins`, `cook_time_mins`, `tags`, `displayIngredients`, `displayInstructions`, `notesValue`, `source_name`, `source_url`; `await navigator.clipboard.writeText(text)` → `toast.success(t('Copied. Paste it into your AI chat.'))`; on any throw (including no `navigator.clipboard`) → `toast.error(t('Could not copy. Your browser did not allow it.'))` / „Kopieren ging nicht. Dein Browser hat es nicht erlaubt.“

- [ ] **Step 1: Write the failing e2e** `tests/e2e/recipeForChat.spec.ts` (mock backend, the Margherita pizza, `context.grantPermissions(['clipboard-read', 'clipboard-write'])` as in `adminPrompts.spec.ts`):
  - `copies the recipe as shown` — Increase servings once, ⋯ → *Copy for an AI chat*; toast `Copied. Paste it into your AI chat.` visible; clipboard contains `'Serves 3'`, `'450g flour'`, `'1. Prepare dough.'`, the note, and not `'Calories'`.
  - `says so when the clipboard refuses` — `addInitScript` replacing `navigator.clipboard.writeText` with one that rejects; after the click the error toast is visible.
  - `a connected account's recipe offers it too` — only if the mock backend already has a linked recipe; otherwise covered by the entry sitting outside `!isLinked` (checked in review).
- [ ] **Step 2: Run** `E2E_PORT=5197 npx playwright test tests/e2e/recipeForChat.spec.ts --trace off --reporter=line` — expect FAIL (no menu entry).
- [ ] **Step 3: Add the entry** and the German for its two new keys.
- [ ] **Step 4: Run the spec again** — expect PASS; then `tests/e2e/recipeActions.spec.ts` (the bar's shape, Delete still last).
- [ ] **Step 5: Release note** `2027-01-27` / `2026-12-13`: title "Talk to an AI while you cook", one item: "⋯ → Copy for an AI chat copies the recipe as you see it, scaled and translated. Paste it into a chat with Claude or another assistant and ask while you cook." German in `admin.ts`. **CLAUDE.md**: a sentence in the `RecipeDetail` component line and a Key Pattern bullet.
- [ ] **Step 6: Verify** `npm run lint`, `npx tsc -b`, `npm run test`, `npm run build` — all clean.
- [ ] **Step 7: Commit** — "Copy a recipe for an AI chat".
