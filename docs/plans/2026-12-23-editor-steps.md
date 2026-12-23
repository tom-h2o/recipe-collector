# The recipe editor, a field per step: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the recipe editor and the translation editor usable on a phone. Each step gets its own card with drag, ⋯ menu and insert. Ingredients get the same cards. The form gets three sections with a sticky bar to jump between them.

**Architecture:**
- Pure helpers split instructions into steps and join them back (`src/lib/editorSteps.ts`).
- A pointer-event hook reorders a list by its grip (`src/hooks/useSortableDrag.ts`).
- A shared card shell (`src/components/editor/SortableCard.tsx`) is used by a new `StepsEditor` and the rewritten `IngredientRowsEditor`.
- `RecipeForm`'s editor step and `TranslationForm` are rebuilt from these.
- Storage is unchanged: `instructions` stays one string with a step per line.

**Tech Stack:** React 19, TypeScript, Tailwind, Vitest, Playwright (chromium, touch through CDP).

**Spec:** `docs/design/2026-12-23-editor-steps.md`

## Global Constraints

- `recipes.instructions` stays one string. The editor splits on `/\n+/`, trims each step and drops empty ones. It saves with `steps.join('\n')`, exactly as `splitSteps()` in `api/_lib/translationGuard.ts` reads it.
- Every tap target is at least 44 px. The grip is 44 × 44 px.
- No new npm dependency.
- English text is the i18n key. Every new text gets German in `src/i18n/de/recipe.ts`, using "du".
  - Existing keys are reused: Ingredients → Zutaten, Instructions → Zubereitung, More → Mehr, Delete → Löschen.
  - New keys: `Basics` → `Grunddaten`, `Step {n}` → `Schritt {n}`, `Add a step here` → `Hier Schritt einfügen`, `Move up` → `Nach oben`, `Move down` → `Nach unten`, `Drag to move` → `Zum Verschieben ziehen`, `Options for step {n}` → `Optionen für Schritt {n}`, `Options for ingredient {n}` → `Optionen für Zutat {n}`, `Add at least one step.` → `Füge mindestens einen Schritt hinzu.`
- Existing accessible names stay, since e2e specs match on them:
  - `Title`;
  - placeholders `qty` and `ingredient`;
  - `Amount for ingredient {n}`, `Prep notes for ingredient {n}`, `Part of the dish for ingredient {n}`;
  - ids `#source-url`, `#source-name`, `#original-language`.
- In the translation editor nothing is added, removed or moved. That covers steps (`fixed`) and ingredients (`fixedRows`).
- Release note in `src/lib/changelog.ts`: id one more than the newest, `date` `'2026-12-23'`. German text goes in `src/i18n/de/admin.ts`.

## Review Focus

1. **A new recipe entered by hand has no steps.** The editor shows one empty card. Saving with every step empty is refused with "Add at least one step." in a `role="alert"`, and nothing is saved. Owner: Task 5.
2. **Pasting several lines into the middle of a step** gives: the text before the cursor plus the first line, then each further line as its own step, then the text after the cursor added to the last pasted line. Nothing is lost. Owner: Task 1 (`pasteIntoStep`), Task 3.
3. **Enter while an IME is composing** (`isComposing`, German dead keys, Japanese) does not add a step. Owner: Task 3.
4. **Dragging a card on a phone moves the card, not the page,** and the form scrolls by itself near its edges. The recipe sheet behind the form does not close. Owner: Tasks 2 and 6 (CDP touch drag in a 390 × 600 viewport, with a list longer than the screen).
5. **Deleting the only step** leaves one empty card, not an empty list with no way to add. Owner: Task 3.

---

### Task 1: Steps as a list

**Files:**
- Create: `src/lib/editorSteps.ts`
- Test: `src/lib/editorSteps.test.ts`

**Interfaces:**
- Produces:
  - `toSteps(instructions: string | null | undefined): string[]` gives at least `['']`.
  - `fromSteps(steps: string[]): string`.
  - `moveItem<T>(list: T[], from: number, to: number): T[]`.
  - `pasteIntoStep(step: string, selStart: number, selEnd: number, pasted: string): string[]` returns the steps that replace this one: one entry when `pasted` has no line break.

- [ ] **Step 1: Write the failing tests.** Each case and its expected result:

  | Input | Expected |
  |---|---|
  | `toSteps('A.\n\n  B.  \n')` | `['A.', 'B.']` |
  | `toSteps('')` | `['']` |
  | `toSteps(null)` | `['']` |
  | `fromSteps(['A.', ' ', 'B. '])` | `'A.\nB.'` |
  | `fromSteps(toSteps(x))`, x = `'1. Mix.\nBake 20 min.'` | `x` (round trip) |
  | `moveItem(['a','b','c'], 0, 2)` | `['b','c','a']` |
  | `moveItem(['a','b','c'], 2, 0)` | `['c','a','b']` |
  | `moveItem(list, 1, 1)` | an equal copy |
  | `pasteIntoStep('Mix well.', 4, 4, 'A\nB')` | `['Mix A', 'B well.']` |
  | `pasteIntoStep('Mix.', 0, 4, 'One\r\n\r\nTwo')` | `['One', 'Two']` |
  | `pasteIntoStep('Mix.', 3, 3, 'x')` | `['Mixx.']` |

- [ ] **Step 2: Run** `npx vitest run src/lib/editorSteps.test.ts`. Expected: it fails because the module is missing.
- [ ] **Step 3: Implement the four functions.** `pasteIntoStep` splits `pasted` on `/\r?\n+/`, drops lines that are empty after trimming, and adds the text before the cursor to the first line and the text after it to the last line.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Editor: steps as a list".

### Task 2: Dragging by a grip

**Files:**
- Create: `src/hooks/useSortableDrag.ts`
- Test: `src/hooks/useSortableDrag.test.ts`

**Interfaces:**
- Consumes: `moveItem` (Task 1).
- Produces:
  - `dropIndex(pointerY: number, rects: { top: number; height: number }[], from: number): number`. It is pure: the index the dragged item would take, compared against each other item's middle.
  - `useSortableDrag(count: number, onMove: (from: number, to: number) => void)`. It returns:
    - `{ dragging: number | null; over: number | null; offsetY: number }`;
    - `itemRef(i): (el: HTMLElement | null) => void`;
    - `gripProps(i)`, spread onto the grip button: `onPointerDown`, `style: { touchAction: 'none' }`, `aria-roledescription`.

- [ ] **Step 1: Write the failing tests for `dropIndex`.** Use three rects of height 40 at top 0, 40 and 80.

  | Call | Expected |
  |---|---|
  | `dropIndex(5, rects, 2)` | `0` |
  | `dropIndex(70, rects, 0)` | `1` |
  | `dropIndex(500, rects, 0)` | `2` |
  | `dropIndex(-50, rects, 1)` | `0` |
  | `dropIndex(55, rects, 1)` | `1` (over its own place) |

- [ ] **Step 2: Run** `npx vitest run src/hooks/useSortableDrag.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - On `pointerdown` on the grip: call `setPointerCapture` and record the rects of every item.
  - On move: set `offsetY` and `over = dropIndex(...)`. Auto-scroll the nearest scrolling ancestor (`overflow-y: auto`) by up to 12 px a frame while the pointer is within 48 px of its top or bottom edge. Re-measure after it scrolls.
  - On up: call `onMove(from, over)` when they differ. On cancel: do nothing.
  - Call `preventDefault` and `stopPropagation` on the grip's pointer and touch events. A parent sheet's swipe-to-close never sees them.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Editor: drag a card by its grip".

### Task 3: Card shell and the steps editor

**Files:**
- Create: `src/components/editor/SortableCard.tsx`
- Create: `src/components/editor/StepsEditor.tsx`
- Modify: `src/i18n/de/recipe.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2; `AnchoredMenu` (`src/components/AnchoredMenu.tsx`).
- Produces:
  - `SortableCard({ index, label, menuLabel, fixed, drag, onMoveUp, onMoveDown, onDelete, children })`.
    - The card has the grip at the start (`aria-label` "Drag to move"), the children, and a ⋯ button (`aria-label` = `menuLabel`). The ⋯ opens Move up, Move down and Delete; Move up is disabled on the first card and Move down on the last.
    - With `fixed`, there is no grip and no ⋯.
    - While dragged, the card follows with `translateY(offsetY)` and a shadow, and the others shift to make room.
  - `StepsEditor({ steps, onChange, fixed?, error? })`, where `steps: string[]`, `onChange: Dispatch<SetStateAction<string[]>>` and `error` is shown under the list as `role="alert"`.
    - Each card shows its number and a `Textarea` with `aria-label` `Step {n}`. The textarea grows with its text: `field-sizing-content` already exists on `Textarea`; where `CSS.supports('field-sizing', 'content')` is false, set the height to `scrollHeight` on input.
    - Unless `fixed`, a quiet button "Add a step here" sits after every card (44 px high, full width). It inserts `''` there and focuses it.
    - **Enter** with the caret at the very end, no Shift, and `!e.nativeEvent.isComposing` inserts an empty step after this one and focuses it. With `fixed`, Enter does nothing; a step holds no line breaks.
    - **Paste** with a line break calls `pasteIntoStep` and replaces this step with the result.
    - **Delete** removes the step. Deleting the last one leaves `['']`.

- [ ] **Step 1: Write the failing component test** in `src/components/editor/StepsEditor.test.tsx` (Testing Library, as in `src/components/AuthGate.test.tsx`). Cases:
  - It renders `Step 1` and `Step 2` for `['A.', 'B.']`.
  - Enter at the end of step 1 gives `['A.', '', 'B.']`, and focus is on `Step 2`.
  - Enter while composing changes nothing.
  - Pasting "X\nY" at the end of step 2 gives `['A.', 'B.X', 'Y']`.
  - ⋯ → Delete on the only step gives `['']`.
  - ⋯ → Move down on step 1 gives `['B.', 'A.']`.
  - With `fixed`, there is no "Drag to move", no "Add a step here" and no ⋯.
- [ ] **Step 2: Run** `npx vitest run src/components/editor`. Expected: FAIL.
- [ ] **Step 3: Implement** both components and the German keys from Global Constraints.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Editor: a card per step".

### Task 4: Ingredient cards

**Files:**
- Modify: `src/components/IngredientRowsEditor.tsx`
- Test: `src/components/editor/IngredientRowsEditor.test.tsx`

**Interfaces:**
- Consumes: `SortableCard`, `useSortableDrag`, `moveItem`.
- Produces: the same props as today (`ingredients`, `onChange`, `fixedRows`).

- [ ] **Step 1: Write the failing test.**
  - ⋯ → Move down on ingredient 1 swaps rows 1 and 2.
  - ⋯ → Delete removes the row.
  - "Add", "Add first ingredient" and the part suggestion behave as today.
  - With `fixedRows`, there is no grip and no ⋯.
- [ ] **Step 2: Run** `npx vitest run src/components/editor`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Each row becomes a `SortableCard` (menuLabel `Options for ingredient {n}`). Amount (`w-20`) and name sit on the top line. Prep notes and part sit on the second line, full width, side by side from `sm` and stacked below it.
  - Remove the ChevronUp, ChevronDown and X buttons.
  - Keep the "A recipe in parts" hint.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then run `npx vitest run` with no failures.
- [ ] **Step 5: Commit** with the message "Editor: ingredient cards".

### Task 5: Sections, jump bar, steps in the recipe editor

**Files:**
- Create: `src/components/editor/EditorSections.tsx`
- Modify: `src/components/RecipeForm.tsx`
- Modify: `tests/e2e/pasteRecipe.spec.ts:66`, `tests/e2e/editInRecipe.spec.ts:126`
- Modify: `src/i18n/de/recipe.ts`

**Interfaces:**
- Consumes: `StepsEditor`, `toSteps`, `fromSteps`, `IngredientRowsEditor`.
- Produces:
  - `EditorJumpBar({ sections, scrollRef })`, where `sections: { id: string; label: string }[]`.
    - It renders `<nav aria-label={t('Sections')}>`, sticky at `top: 0` inside the scroll area, with one chip per section (`chipClass(active)` from `src/lib/tags.ts`).
    - A tap scrolls the scroll area so the section's heading sits just below the bar.
    - The active chip is the last section whose top has passed the bar. It is computed on `scroll` and marked `aria-current="true"`.
    - German key: `Sections` → `Abschnitte`.

- [ ] **Step 1: Update the two e2e lines to the new fields, so they fail.**
  - In `pasteRecipe.spec.ts:66`: `expect(page.getByLabel('Step 1')).toHaveValue('<EXTRACTED's first line>')`, plus a check that the number of `Step n` fields equals the number of lines.
  - In `editInRecipe.spec.ts:126`: `page.getByLabel('Step 1').fill('Bake.')`.
- [ ] **Step 2: Run** `E2E_PORT=5199 npx playwright test pasteRecipe editInRecipe --trace off`. Expected: FAIL.
- [ ] **Step 3: Implement in `RecipeForm`'s editor step.**
  - State `steps: string[]` replaces `instructions`: `toSteps` on load and on reading; `fromSteps` in the payload.
  - Three sections with serif headings `<h3 id=...>`: Basics, Ingredients, Instructions. The `EditorJumpBar` sits first in the scroll area.
  - "More" is a `<details>` at the end holding Original Language and Source. It is `open` when `originalLanguage`, `sourceName` or `sourceUrl` is set.
  - Submit with `fromSteps(steps) === ''` sets the error "Add at least one step.", scrolls to Instructions and saves nothing.
- [ ] **Step 4: Run** the e2e command from Step 2 and `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Editor: sections with a jump bar, a field per step".

### Task 6: Translation editor, the e2e spec, notes, full run

**Files:**
- Modify: `src/components/TranslationForm.tsx`, `tests/e2e/editTranslation.spec.ts:64`
- Create: `tests/e2e/editorSteps.spec.ts`
- Modify: `src/lib/changelog.ts`, `src/i18n/de/admin.ts`, `CLAUDE.md` (the `RecipeForm` and `TranslationForm` bullets, and a line for `src/lib/editorSteps.ts`)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write `tests/e2e/editorSteps.spec.ts`.** Use the mock backend, a 390 × 600 viewport, `hasTouch`, `isMobile`. Cases:
  - **Jump bar:** open Edit on the pizza and tap the Instructions chip. The `Step 1` field is in view and not under the bar.
  - **One step:** change `Step 2` only and save. The PATCH body's `instructions` equals the original with only line 2 changed.
  - **Insert:** "Add a step here" after step 1, type, save. The new line is second.
  - **Drag:** use a recipe of 12 steps. Drag the grip of step 1 below step 3 with CDP `Input.dispatchTouchEvent` (as in `touchFeel.spec.ts`). The saved order is 2, 3, 1, … The scroll top of `[data-slot="dialog-content"]`'s scroll area is unchanged unless the edge was reached, and the recipe behind the form is still open.
  - **Manual recipe:** with no steps, saving shows "Add at least one step." and no POST is sent.
  - **Translation editor:** it shows `Step 1`, `Step 2` with no grip and no "Add a step here". Editing step 2 saves `'Teig vorbereiten.\n<new>'`.
- [ ] **Step 2: Update `editTranslation.spec.ts:64`** to check `Step 1` and `Step 2`.
- [ ] **Step 3: Implement in `TranslationForm`.** Use `StepsEditor` with `fixed`; state `toSteps(initial.instructions)`; save `fromSteps(steps)`. Drop the "One step per line." hint. Ingredients stay `fixedRows`.
- [ ] **Step 4: Add the release note.**
  - English: "Editing a recipe, made for the phone". Items: "Every step has its own field: tap step 5, change it, save." and "Steps and ingredients move by dragging their handle; new steps go exactly where you want them."
  - German, with no painter names: "Rezepte bearbeiten, fürs Handy gemacht". Items: "Jeder Schritt hat sein eigenes Feld: Schritt 5 antippen, ändern, speichern." and "Schritte und Zutaten verschiebst du am Griff; neue Schritte landen genau da, wo du sie haben willst."
- [ ] **Step 5: Run** `npm run lint`, `npm run build`, `npx vitest run`, and the full e2e suite in the background (`E2E_PORT=5199`). Expected: all pass. Fix whatever the suite shows; `a11y.spec.ts` audits the editor.
- [ ] **Step 6: Take a phone screenshot** of the editor (chromium, 390 × 844, `isMobile`, `hasTouch`, `deviceScaleFactor: 2`) and look at it.
- [ ] **Step 7: Commit** with the message "Translation editor: a field per step; release note", push the branch, and open the PR.
