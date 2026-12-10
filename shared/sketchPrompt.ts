/**
 * The prompt for a drawn picture of a dish: one fixed style, the same for
 * every recipe, and the dish's own look (`recipes.dish_look`, migration 0084,
 * written by the tagging call). Shared because the server will send it to an
 * image model and Admin shows it per recipe, to try in an image model by hand
 * while the style is chosen.
 *
 * The style is a first draft (a thick black marker on cream paper); nothing
 * draws pictures yet.
 */

export const SKETCH_STYLE = `A very simple drawing, like a quick doodle on a kitchen notepad.
- Drawn with a thick black felt-tip marker: bold, confident, slightly wobbly lines of one weight.
- On plain cream-coloured paper, nothing else in the picture.
- Simple shapes, almost an icon, no shading, no hatching, no colour fills.
- No text, no letters, no numbers, no people, no hands, no table or background.
- The dish centred, seen from slightly above, with plenty of empty paper around it.`;

/** The full prompt for one dish. */
export function sketchPrompt(dishLook: string): string {
  return `${SKETCH_STYLE}

The dish: ${dishLook.trim()}`;
}
