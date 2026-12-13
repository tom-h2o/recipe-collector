# A recipe for an AI chat — short design

Approved by the owner on 2026-12-13 (copy only, no iPhone share menu for now).

## Intent

While cooking or baking, the owner wants to talk to Claude about the recipe,
by voice in the Claude app, hands full of dough. Claude has to know the recipe
first, so the app gives it as text to paste into a new chat. "Ask about this
recipe" already exists in the app, but it is typed and ends after six
questions.

## Goals

- One entry in the recipe's ⋯ menu, **Copy for an AI chat** / **Für KI-Chat
  kopieren**, under *Print or save as PDF*. It copies the text and says so:
  "Copied. Paste it into your AI chat." / "Kopiert. Füge es in deinen KI-Chat
  ein."
- The text is the recipe **as it is shown**: the servings it is scaled to,
  the chosen translation, °C or °F. Same source as cook mode and the print
  sheet (`displayIngredients`, `displayInstructions`, `scaledServings`).
- It is written in the app's language and begins with a short note to the
  assistant. The note says the person is cooking with their hands full. It
  asks for short answers that read well aloud, without tables, and for the
  assistant to ask which step they are at when that matters.
- The text holds the title, the description, what the recipe makes and its
  times, and the ingredients grouped by part. Then come the numbered steps,
  the notes and the source.
- It works for a connected account's recipe too: it only reads.
- Nothing goes to the server: no AI call and nothing from the allowance.
- A release note, since people will see the change.

## Non-goals

- The iPhone share menu (Web Share API). The owner left it out for now.
- Nutrition, pictures and tags. They are not needed to cook and would make
  the text longer to read.
- Sending the recipe to Claude directly, or any account link to Claude.

## Anti-goals

- A text that differs from the screen. For example, if the recipe is halved
  on screen, the text must not hand back the original amounts.
- Markdown tables or heavy formatting. The answers are meant to be heard.

## Approaches

1. **Copy to the clipboard** (chosen). It works on every device. The person
   opens Claude and pastes.
2. **The iPhone share menu.** One tap to the Claude app. How that app takes
   shared text could not be checked from here. The owner left it out for
   now. It can be added later beside the copy entry.
3. **The public link.** It does not work for this. The page behind it is
   drawn in the browser, so a chat that opens it finds almost nothing.

## Left to the builder

- The exact wording of the note and the headings, in both languages.
- Line layout: plain text, a heading per section, "- " before each
  ingredient, "1." before each step.
- When the clipboard refuses, say so in a notification. Do not fail
  silently.
