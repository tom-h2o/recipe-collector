# Amounts belong to the recipe, not to a language

Agreed in conversation on 2026-12-23; this document is for approval.

## Why

Since 0099 a translation can be edited, amounts included. A person who writes "less sugar" into the German translation of a cake thinks they changed *the recipe*. What actually changes is the German view only. The English view, the shopping list and the nutrition keep the old amount. Amounts must be one truth, whatever language the recipe is shown in.

## What production holds (2026-12-23)

- **Translations:** 17 stored. In 105 of 206 translated ingredients the amount text differs from the original. In nearly every case only the unit word changed: "2 tbsp" → "2 EL", "1 szklanka" → "1 glass".
- **Unit words in originals:**
  - German: g (169), TL (74), EL (69), ml, Prise, Päckchen, l, Stück, Bund, Glas, Zehe, Messerspitze, Dose, kg.
  - English: tbsp/tablespoon(s), cup(s), tsp/teaspoon, oz, clove(s), pinch.
  - Polish: szklanki.

## What a person sees

- **The number in every language is the original's,** scaled as now. A translation supplies only the words around it.
- **Editing an amount in the translation editor changes the recipe.** Writing "150 g" where the German translation said "200 g" saves 150 g in the original too. The shopping list, nutrition and every other language then show 150 g. The editor says so under the amounts: "Amounts are the recipe's own: a change here applies in every language."
- **Units nobody uses here are converted for display:** cups → g for known dry ingredients, else ml; fl oz → ml; oz, lb → g (°F already has its own setting).
  - EL and TL, tbsp and tsp, pinch/Prise, can/Dose, clove/Zehe and the like are translated, never converted.
- **A converted amount is marked:** "≈ 250 g", with the amount as the recipe writes it ("2 cups") on a small line under it; on paper and in the AI-chat copy as "≈ 250 g (2 cups)". Asked for on 2026-12-23.
- **Settings → General gets a choice beside °C/°F:** "Units: Metric / As in the recipe". "As in the recipe" shows cups as cups everywhere, the original included. Metric is the default.

## How

1. **`displayAmount(original, translated, { from, to, metric })`** in `src/lib/amounts.ts`, pure:
   - If the translated amount carries the same numbers as the original, use its words: the AI's own translation of the unit.
   - Otherwise (the original was changed later, or there is no translation) translate the unit word from a small dictionary for en/de/fr/es.
   - A word the dictionary does not know stays as written.
   - Then convert cups/oz/lb/fl oz when Metric is on.
   - Scaling runs on the original's numbers before any of this, so a scaled recipe shows the same number in every language.
2. **Saving from the translation editor** writes the changed amounts into the original's ingredient at the same index (`carryAmount()`):
   - Only the numbers changed → the original keeps its own words with the new numbers ("2 tbsp", German edited to "1 EL" → "1 tbsp").
   - The unit changed too → the dictionary maps it.
   - The dictionary does not know the unit → the text is stored as typed.
   - The translation editor keeps the original's rows (no moving, removing or adding), because amounts are carried by position. Added while building.
   - The original is saved through the normal recipe update (owner only, asks for the row back), then the translation row. Nutrition is not estimated again, as after an edit of the original (the app does not re-estimate on edits; ⋯ → Regenerate nutrition does). Corrected while building: the first draft said it was.
3. **What else reads the shown amount:** cook mode, print, "Copy for an AI chat", the public page and the recipe table all go through `displayIngredients`. Scaling, the shopping list and nutrition read the original and are unchanged.
4. **The translate prompt is unchanged.** Its amount is still asked for, because it is what supplies the translated unit words in rule 1.
5. **Data:**
   - One small migration (0100): `settings.unit_system` (`'metric' | 'original'`, null = metric) on the person's own row, with `EXPECTED_SCHEMA`.
   - Stored translations are not rewritten. Rule 1 already ignores an amount whose numbers no longer match.

## Approaches considered

1. **Amounts only in the original; the translation editor shows them read-only:** simplest, but a person editing the German view cannot fix an amount there.
2. **Amounts edited anywhere, stored once in the original, units translated and converted for display** (chosen in conversation).
3. **Amounts stored per language and copied on every edit:** many copies to keep in step, and conversions drift.

## Left open (my calls unless corrected)

- ~~Cups become ml, also for flour or sugar.~~ **Decided 2026-12-23: grams where the ingredient is known.** A short table of what a cup of a dry ingredient weighs (flour, sugar, powdered and brown sugar, butter, oats, rice, cocoa, ground nuts, chopped nuts, cornstarch, grated cheese, breadcrumbs, coconut, chocolate chips), recognised by its name in en/de/fr/es/pl. Anything else, liquids included, becomes ml.
- **The setting is per person, not per recipe.** "As in the recipe" is the way to see tablespoons and cups as written.
