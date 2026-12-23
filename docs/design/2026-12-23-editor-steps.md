# The recipe editor, made for a phone: a field per step

Agreed with the owner on 2026-12-23 ("Passt").

## Why

The editor (`RecipeForm`'s editor step, and `TranslationForm`) is one long
column with no structure: title, yield and times, picture address,
description, ingredients, steps, language, source. The steps are one text
field, so changing a word in step 5 on a phone means scrolling the whole
form and then finding the place inside a large block of text. The arrows
that move an ingredient are 20 px wide and hard to hit. The owner wants to
reach one step quickly, change it and save, and to move or insert steps.

## Goals

- **Sections with a bar to jump to them.** The editor has three sections:
  *Basics* (title, yield, times, picture, description), *Ingredients* and
  *Method*. A bar of three chips sits above them and stays in view while
  the form scrolls. Tapping a chip scrolls to its section. The bar marks the
  section in view.
- **Language and source move to a folded "More" section at the end.** It
  opens by itself when it holds something that was read in.
- **Each step is its own card.** The card holds the step's number and a
  text field that grows with its text.
  - It has a grip (44 px) to drag it with a finger, mouse or pen. The
    numbers follow while it moves.
  - Its ⋯ menu offers *Move up*, *Move down* and *Delete*, for whoever
    cannot or does not want to drag (keyboard, screen reader).
  - Between two cards, and after the last, a quiet "+ Add a step here".
  - **Enter at the end of a step** adds an empty step after it and moves
    the cursor there.
  - **Pasting several lines into a step** splits them into steps.
- **Ingredients get the same card.** Amount and name sit on top, the prep
  notes and the part in full width underneath. The card has the same grip
  and ⋯ menu. The 20 px arrows go.
- **The translation editor uses the same cards without** grip, insert, ⋯ or
  Enter-adds. Step *n* of a translation stays step *n* of the original,
  exactly as with the ingredients (`fixedRows`).
- **Save stays visible** at the bottom, as now.

## Non-goals

- Editing a single step from the recipe view (tap step 5 while reading).
  This was offered as the alternative and left for later, if the editor
  is not quick enough.
- Any change to how steps are stored. `recipes.instructions` stays one
  string. A step is still what lies between two line breaks, which is
  what the recipe, cook mode, printing, the public page and translation
  (`splitSteps()`) already read. The editor splits on opening and joins
  with `\n` on saving. Empty steps are left out.

## Anti-goals

- The editor must not lose text. Splitting and joining must give back
  exactly the steps that were there. A step that held a line break inside
  it was already two steps everywhere else.
- No dependency that drags the page instead of the card. While a card is
  dragged, the page must not scroll under the finger.

## Approaches

- **A field per step with a grip, written for this app (chosen).** It uses
  pointer events on the grip and works with touch, mouse and pen. The page
  is held still while dragging, and the form's scroll area scrolls by
  itself near its top and bottom edges. The app already does its own
  gestures this way (`useSwipeToClose`, the planner's swipe to remove), and
  the e2e suite drives touch through CDP.
- **A drag library (`@dnd-kit`).** It brings keyboard dragging and
  auto-scroll for free, but adds a dependency for two lists. The ⋯ menu
  already covers the keyboard.
- **Arrows only, no dragging.** This is the least work, but it is what the
  owner finds hard to use today.

The grip-and-pointer approach was my call: the owner asked for drag and
drop and left the how open.

## Left to the builder

- The exact look of the cards, within the app's surfaces (`sk-*` tokens,
  serif section headings, 44 px targets).
- The section names in German. Use the glossary in `src/i18n/de/common.ts`.
- Whether the jump bar scrolls with `scrollIntoView` or by offset. It must
  land with the section heading below the bar, not under it.
