# Cooked history ("Gekocht"-Verlauf)

Approved approach: one row per time a person cooks a recipe (variant 1). Owner's
choice, 2026-12-18/19.

## Why

"Saved is not cooked" is the app's motto, and nothing in the app knows whether
a recipe was ever cooked. The point is to bring saved recipes back to the table:
see at a glance when a dish was last made, and find the ones that have not been
cooked for a while or never.

The owner cooks mostly with the recipe on screen, not in cook mode, and usually
ends up scrolled down at the steps. So the mark is a button in the recipe,
including one right after the last step; cook mode only offers it.

## Goals

- Mark a recipe as cooked today with one tap, from the recipe.
- See "Last cooked 3 weeks ago · 5×" in the recipe, and a short form on the card.
- Find recipes not cooked for a while, and recipes never cooked.
- Sort by most recently cooked.
- Undo a mistaken tap; remove a wrong entry later; add a day that was forgotten.

## Non-goals

- No reminders, notifications or anything the app does by itself.
- No AI. (A later "plan my week" suggestion may read this history; not now.)
- No inference from the meal planner: it is barely used (12 rows from 2 people
  in production on 2026-12-18), and planned is not cooked.
- No statistics page.

## Anti-goals

- A prompt or dialog that stands in the way of cooking. Every offer is one tap
  to accept and costs nothing to ignore.
- Counting something the person did not confirm.

## Facts that shape it

- 63 recipes, 5 owners, no connected accounts (2026-12-18).
- Ratings are per person (`recipe_ratings`); cooking is per person the same way.
  A connected account's reader may mark the other's recipe cooked; it is their
  own row and never shows as the owner's.
- Sort, filters and paging run in the database (`fetchRecipes`/`loadMore`,
  `applyTagFilter`, the `rating` sort). Whatever "last cooked" is must be
  usable there for the person reading.
- Computed fields that answer for the reader already exist (`painting`,
  `painting_over_photo`, `cover_photo`, migration 0093/0095) and must be named
  in a select to come back (`RECIPE_SELECT`).

## Approaches considered

1. **A row per cooking** (`recipe_cooked`: recipe, person, day). Last cooked,
   count and history are derived. Undo removes one row; each person has their
   own; a later suggestion can use the history. Last cooked has to be computed
   per reader for sort and filter (cheap at this size). **Chosen.**
2. Two columns on `recipes` (last cooked, count). Simplest, but undo cannot
   restore the previous date, a reader's cooking would count as the owner's, no
   history.
3. Tick planned meals as cooked. Does not fit: the owner cooks without a plan.

## Design

### Data (one migration, the next number after 0096)

- Table `recipe_cooked`: `recipe_id` (→ recipes, cascade), `user_id`
  (→ auth.users, cascade, default `auth.uid()`), `cooked_on date`,
  `created_at`. Primary key `(recipe_id, user_id, cooked_on)`: one entry per
  person, recipe and day.
- RLS: a person reads, inserts and deletes only their own rows; insert only for
  a recipe they may read (the same visibility as `recipes_select`, so a
  connected account's recipe works). No update.
- `cooked_on` is the browser's local date (cooking at 23:30 is that day, not
  UTC's next one). The database refuses a date in the future beyond one day
  (time zones) and before 2000.
- Two computed fields on `recipes`, answered for the reader (`auth.uid()`):
  `last_cooked` (date or null) and `cooked_count` (integer). Added to
  `RECIPE_SELECT` and every list read that names the picture fields; reads made
  before the migration job retry without them like the picture fields do.
- Account deletion and recipe deletion remove the rows by cascade. A copy made
  by a share does not take the sender's history.

### In the recipe

- Under the title, one line: "Last cooked 3 weeks ago · 5×" / "Never cooked",
  and a button **Cooked today** (`Heute gekocht`). After a tap the line reads
  "Cooked today · 6×" and a notification offers **Undo** for 5 s. When today is
  already marked, the button shows the done state ("Cooked today ✓") and a tap
  does nothing but say so (no second row).
- After the last step, the same button: "Done? **Cooked today**". Same
  behaviour, same state.
- Tapping the line opens a small sheet: the dates, newest first, each with a
  remove control, and **Add another day** (a date, today or earlier) for a day
  that was forgotten.
- Relative wording: today, yesterday, n days ago (up to 13), n weeks ago (up to
  8), n months ago (up to 11), over a year ago. German with the same steps.

### Cook mode

- When cook mode is closed after the last step was reached and today is not yet
  marked, a notification: "Mark as cooked today?" with one action. Ignoring it
  records nothing.

### The list

- Card: in its meta line, "cooked 3 wk. ago" (short form); nothing for never
  cooked, so the card does not nag.
- Filters sheet: a group **Cooked** with two choices, one at a time:
  **Not for a while** (last cooked more than 60 days ago, or never) and
  **Never**. They combine with the other filters like a tag group.
- Sort: **Recently cooked** (last cooked first, never cooked last, then newest
  first).
- Marking or unmarking updates the recipe in the list without a reload.

### Release note

"Cooked" / „Gekocht“: mark a recipe as cooked, see when you last made it, find
what you have not cooked for a while.

## Left to the builder

- Exact placement and look of the line and buttons, within the app's existing
  chip/button styles; must fit 320 px and German.
- Whether "Not for a while" should be a direct chip too, if the Filters sheet
  hides it too well (default: sheet only).
- Whether `admin_usage()` counts a cooked mark as activity (suggested: yes,
  as "saved anything").
- Test plan: pgTAP for the RLS and the computed fields, unit tests for the
  relative wording and the filter/sort building, e2e for mark, undo, after the
  last step, the sheet, the filter and the sort, at 320 px and in German.
