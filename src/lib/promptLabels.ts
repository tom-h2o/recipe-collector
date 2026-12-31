import { msg } from '../i18n';

/**
 * What Admin → Prompts calls each prompt the server lists (api/_lib/promptCatalog.ts),
 * and when it is sent. Keyed by the catalog's ids; tests/unit/promptCatalog.test.ts
 * holds the two lists equal.
 */
/** When every picture prompt is sent; one text for all of them. */
const PICTURE_WHEN = msg('Only when the admin has chosen an image model in Admin → System: one style of a scene at once, when a person waits for it, and the other styles through Batch mode.');

export const PROMPT_LABELS: Record<string, { title: string; when: string }> = {
  page: {
    title: msg('Recipe from a web page'),
    when: msg('A link pasted in the app, a page sent from Safari, or a link shared from another app.'),
  },
  photo: {
    title: msg('Recipe from a photo or screenshot'),
    when: msg('One picture. A camera photo runs as "Photographed pages", a screenshot as "Recipe extraction".'),
  },
  photos: {
    title: msg('Recipe from several pictures'),
    when: msg('Several pictures of one recipe, read together. Shown here for three.'),
  },
  pdf: {
    title: msg('Recipe from a PDF'),
    when: msg('A PDF chosen in the add form.'),
  },
  text: {
    title: msg('Recipe from pasted text'),
    when: msg('Text pasted in the add form.'),
  },
  tag: {
    title: msg('Tags and search words'),
    when: msg('After every save, and for Admin → System → Add search words and questions.'),
  },
  nutrition: {
    title: msg('Nutrition estimate'),
    when: msg('After every save.'),
  },
  translate: {
    title: msg('Translation'),
    when: msg('Choosing a language a recipe has no translation in yet.'),
  },
  ask: {
    title: msg('Ask about this recipe'),
    when: msg('A question about the open recipe, with the conversation so far. Shown for an app in German: the answer is written in the app\'s language.'),
  },
  scale: {
    title: msg('Scaling'),
    when: msg('Changing the servings of a recipe.'),
  },
  shopping: {
    title: msg('Shopping list'),
    when: msg('Making the list from the meals ticked on the shopping page, with the pantry.'),
  },
  suggest: {
    title: msg('What can I cook?'),
    when: msg('The ingredients a person typed and up to 30 of their recipes.'),
  },
  'cup-weights': {
    title: msg('What a cup weighs'),
    when: msg('Only for Admin → System → Estimate missing weights: recipes read before the AI was asked for them.'),
  },
  'yield-unit': {
    title: msg('What a recipe makes'),
    when: msg('Only for Admin → System → Check what recipes make: recipes saved before the unit existed.'),
  },
  'cover-check': {
    title: msg('Does the cover show the dish?'),
    when: msg('Before a drawing is made: sent with a recipe\'s own photo, which may be a cookbook page or a handwritten card.'),
  },
  // One per style and variant of a picture (0093), named by the epoch, never by a painter.
  'picture-baroque': { title: msg('Picture: Baroque'), when: PICTURE_WHEN },
  'picture-impressionism': { title: msg('Picture: Impressionism'), when: PICTURE_WHEN },
  'picture-cezanne': { title: msg('Picture: Post-Impressionism'), when: PICTURE_WHEN },
  'picture-cubism': { title: msg('Picture: Cubism'), when: PICTURE_WHEN },
  'picture-pop-frosting': { title: msg('Picture: Pop Art · Frosting'), when: PICTURE_WHEN },
  'picture-pop-screen-print': { title: msg('Picture: Pop Art · Screen print'), when: PICTURE_WHEN },
  'picture-pop-sculpture': { title: msg('Picture: Pop Art · Sculpture'), when: PICTURE_WHEN },
  'picture-modern-abstract': { title: msg('Picture: Modern · Abstract'), when: PICTURE_WHEN },
  'picture-modern-illustration': { title: msg('Picture: Modern · Illustration'), when: PICTURE_WHEN },
  scene: {
    title: msg('Scene of a picture'),
    when: msg('Before a new scene is painted: where and how the dish is seen, with a title, from a direction picked per recipe.'),
  },
  surprise: {
    title: msg('Creative picture'),
    when: msg('Before a Creative picture is painted: a free picture text for the dish. The fixed ending about text and format is added afterwards.'),
  },
  repair: {
    title: msg('JSON repair'),
    when: msg('Only when an answer is not valid JSON: sent once more, to the model that gave it.'),
  },
  'probe-gemini': {
    title: msg('System check (Gemini)'),
    when: msg('Run check in Admin → System, once per Gemini model.'),
  },
  'probe-claude': {
    title: msg('System check (Claude)'),
    when: msg('Run check in Admin → System, once per Claude model.'),
  },
};
