/**
 * The prompt for a drawn picture of a dish: one fixed style, the same for
 * every recipe, the dish's own look (`recipes.dish_look`, migration 0084) and
 * up to three raw ingredients laid beside it (`recipes.sketch_ingredients`,
 * 0091), both written by the tagging call. Shared because the server sends it
 * to the image model (api/_lib/sketch.ts) and Admin shows it per recipe with
 * Copy, to try in an image model by hand.
 *
 * The ingredients are what a cookbook photo lays beside a dish to say what
 * kind it is: in black marker a chocolate mousse is a blob in a glass until a
 * broken bar of chocolate lies next to it.
 */

export const SKETCH_STYLE = `A very simple drawing, like a quick doodle on a kitchen notepad.
- Drawn with a thick black felt-tip marker: bold, confident, slightly wobbly lines of one weight.
- On plain cream-coloured paper.
- Simple shapes, almost an icon, no shading, no hatching, no colour fills.
- No text, no letters, no numbers, no labels or printing on packaging, no people, no hands, no table or background.
- The dish centred, seen from slightly above, with plenty of empty paper around it. Landscape, 4:3.`;

/** "a", "a and b", "a, b and c". */
function listed(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The full prompt for one dish, with the ingredients to lay beside it if any. */
export function sketchPrompt(dishLook: string, ingredients: readonly string[] | null = null): string {
  const beside = (ingredients ?? []).map((i) => i.trim()).filter(Boolean);
  const ending = beside.length
    ? `Beside the dish, smaller and drawn the same way, as in a cookbook photo: ${listed(beside)}. Laid loosely next to the dish, not on it. Nothing else in the picture.`
    : 'Nothing else in the picture.';
  return `${SKETCH_STYLE}

The dish: ${dishLook.trim()}

${ending}`;
}
