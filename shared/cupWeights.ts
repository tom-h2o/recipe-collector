/**
 * What a US cup (240 ml) of an ingredient weighs, by its name in any of the
 * app's languages. Read by the app (cups shown as grams, src/lib/amounts.ts),
 * by Admin → System, which shows the list, and by the server, which asks the
 * AI only about what is not on it.
 *
 * The numbers are the USDA's own weighings (FoodData Central, SR Legacy, April
 * 2018, food_portion.csv; checked 2026-12-31), except coconut flour, which is
 * King Arthur Baking's. Each one's row is in tests/fixtures/usdaCupWeights.json
 * and tests/unit/cupWeights.test.ts compares them: no number without a source.
 *
 * The list is for what weighs much the same in every kitchen. What depends on
 * how it is cut (peppers, onions, mushrooms, chicken) is left off it on
 * purpose: the AI, which reads the preparation too, estimates that once when
 * the recipe is read (`cup_grams`, CUP_WEIGHT_RULE in api/_lib/prompts.ts).
 * The list always wins over that estimate.
 */

/** Grams, or 'ml' for a liquid, which is measured rather than weighed. */
type Weight = number | 'ml';

export type CupGroup = 'baking' | 'grains' | 'dairy' | 'nuts' | 'fruit' | 'liquids';

/**
 * A preparation that changes the weight, as recipes name it, beside the
 * ingredient or in front of it ("1 cup almonds, ground"). An entry with a
 * number for it uses that; the first that fits decides.
 */
const PREPARATIONS = {
  dried: /\bdried\b|getrocknet|séché|\bsec(s|he|hes|[ao]s?)?\b|suszon/,
  ground: /\bground\b|\bmeal\b|\bflour\b|gemahlen|mehl\b|\bpoudre\b|\bfarine\b|\bmoulue?s?\b|\bmolid[ao]s?\b|\bharina\b|mielon|\bmąka\b/,
  slivered: /sliver|stifte\b|stifteln|splitter|bâtonnets/,
  sliced: /\bslice[ds]\b|\bflaked\b|blättchen|gehobelt|scheiben|effilée?s?\b|\btranch|laminad|filetead|rodajas|płatki migdał|plasterk/,
  chopped: /chopped|gehackt|haché|picad|siekan/,
  halves: /\bhalves\b|\bhalved\b|hälften|halbiert|cerneaux|mitades|połówki/,
  cooked: /\bcooked\b(?! (according|as|per|in|until|to|following))|\bleftover\b|day[- ]old|\bgekocht(e[rsnm]?)?\b(?! nach)|vom vortag|\bcuite?s?\b|\bcocid[ao]s?\b|\bugotowan/,
  diced: /\bdiced\b|\bcubed\b|\bcubes\b|gewürfelt|würfel|en dés|en dados|en cub|kostk/,
  fresh: /\bfresh\b|\bsoft\b|frisch|fraîche|\bfresc[ao]|śwież/,
} as const;

export type Preparation = keyof typeof PREPARATIONS;

interface CupRule {
  id: string;
  group: CupGroup;
  pattern: RegExp;
  grams: Weight;
  /** Where the preparation changes it; null leaves it to the AI's estimate. */
  prepared?: Partial<Record<Preparation, number | null>>;
}

/** What something is ruled out by, before anything else is looked at: another food with a listed name in it. */
const OTHER_FOODS: RegExp[] = [
  /butternut|butternuss|butter ?beans?|butterbohne|butterkürbis|butterhead|butter ?(lettuce|salat|kopfsalat|crackers?|cookies?|popcorn)|butterkeks|butterbrot|butterbur|buttergemüse|bread and butter|(apple|pumpkin|cookie|whipped) butter|apfelbutter|powdered peanut butter|peanut butter powder/,
  /sugar ?snap|snap peas|snow peas|mange[- ]?tout|kaiserschote|zuckerschote|zuckererbse|zuckermais|zuckerguss|zuckerstreusel|sugar (cookies?|cones?|pumpkins?|cubes?|substitute)|zuckerersatz/,
  /tortilla|tortell?ini|ravioli|noodle|nudel|nouille|fideo|makaron|macaroni|pasta\b|spaghett|penne\b|vermicelli/,
  /rice (paper|cakes?|crackers?|krispies|cereal|sticks|bran|pilaf)|puffed rice|puffreis|reis(papier|waffel)|cauliflower rice|blumenkohlreis|instant rice|wassereis/,
  /panko|\bbread\b(?! ?(crumbs?|flour))|brot\b|brötchen|brioche|\bpain\b|\bchleb/,
  /\bmix\b|\bblend\b|mischung|cereal|granola|müsli|muesli|crackers?\b|cookies?\b|kekse?\b|popcorn|cheesecake|\bcakes?\b(?! flour)|kuchen(?!mehl)|dough ?nut|donut/,
  /spread\b|aufstrich|nutella|nusscreme|pâte à tartiner|nougat|\bpaste\b|marzipan|\bbran\b|kleie\b|chestnut|kastanie/,
  /(tapioca|tapioka|teff|sorghum|amaranth?|lupine?n?|hemp|hanf|peanut|erdnuss|quinoa|banana|bananen)[- ]?(flour|mehl|starch|stärke)/,
  /milk powder|powdered milk|(dry|dried) (butter)?milk|milchpulver|lait en poudre|leche en polvo|mleko w proszku|cream of (wheat|rice|tartar)/,
  /(cocoa|cacao) nibs|kakaonibs|coffee (beans?|grounds)|(ground|instant) coffee|(coffee|espresso) powder|kaffee(bohnen|pulver)|espressopulver|gemahlener kaffee/,
  /water chestnut|wasserkastanie|nutmeg|muskatnuss|noix de muscade|nuez moscada|noix de coco(?! râpée)/,
  /\bjam\b(?! sugar)|jelly|preserves|konfitüre|marmelade|gelee\b|confiture|mermelada|dżem|fromage blanc/,
];

const LIQUID = { id: 'liquids', group: 'liquids', grams: 'ml' } as const;

/** The first pattern that fits decides, so the more specific one stands first. */
const RULES: CupRule[] = [
  // Poured, though named after something that is weighed.
  { ...LIQUID, pattern: /sauces?\b|saucen\b|soßen?\b|\bsos\b|\bsalsa\b|dressing\b|ketchup|mayonnaise|\bmayo\b|majonez|passata|apfelmus|lik[öo]r\b|liqueur|\blicor\b/ },

  // Cheese before the liquids, for "whole-milk mozzarella".
  { id: 'creamCheese', group: 'dairy', grams: 232, pattern: /cream cheese|frischkäse|queso crema|fromage frais|serek śmietankowy/ },
  { id: 'cottageCheese', group: 'dairy', grams: 225, pattern: /cottage cheese|hüttenkäse|requesón|serek wiejski/ },
  { id: 'ricotta', group: 'dairy', grams: 246, pattern: /ricotta/ },
  { id: 'parmesan', group: 'dairy', grams: 100, pattern: /parmesan|parmigiano|parmezan|pecorino|grana padano/ },
  { id: 'feta', group: 'dairy', grams: 150, pattern: /\bfeta\b|schafs?käse|hirtenkäse/ },
  { id: 'blueCheese', group: 'dairy', grams: 135, pattern: /blue cheese|blauschimmelkäse|gorgonzola|roquefort/ },
  { id: 'cheese', group: 'dairy', grams: 113, prepared: { diced: 132 }, pattern: /cheese|käse|cheddar|mozzarella|gruy[eè]re|emmentaler|gouda|edamer|\bcolby\b|monterey|provolone|manchego|fromage|queso|\bser\b/ },

  // Chocolate: only chips are the same everywhere; milk chocolate is no milk.
  { id: 'chocolateChips', group: 'baking', grams: 170, pattern: /(chocolate|butterscotch|peanut butter) (chips|chunks|morsels)|schoko(laden)?-?(tropfen|drops|stückchen|chips)|pépites de chocolat|chispas de chocolate|krople czekoladowe/ },
  { id: 'puddingRice', group: 'grains', grams: 200, prepared: { cooked: 186 }, pattern: /milchreis|risotto|arborio|carnaroli|sushi ?rice|sushireis|short[- ]grain rice|rundkornreis|riz rond/ },

  // Liquids: buttermilk is not butter, coconut milk not coconut. Whole words
  // where a food begins like one: watermelon, Weintrauben, laitue, aguacate.
  { ...LIQUID, pattern: /milch(?!schoko)|milk(?! chocolate)|(?<!chocolat au )\blait\b|\bleche\b|mleko|maślanka|\bwater\b(?![- ]pack)|wasser\b|\beau\b|\bagua\b|\bwoda\b|\boil\b(?![- ](pack|roast|cured))|öl\b|\bhuile\b|\baceite\b|\bolej\b|\bcream\b(?![- ]style)|sahne|rahm\b|schmand|\bcr[eè]me\b|\bnata\b|śmietan|juice|saft\b|\bjus\b|\bzumo\b|\bsok\b|\bbroth\b|\bstock\b|brühe|fond\b|\bcaldo\b|bulion|\bwine\b|(?<!sch)wein\b|\bvin\b|\bvino\b|\bwino\b|vinegar|essig\b|vinaigre|vinagre|\bocet\b|syrup|sirup|\bsirop\b|jarabe|molasses|melasse|mélasse|melaza|\bhoney\b(?![- ]roast)|honig\b|\bmiel\b|miód|yog[h]?urt|joghurt|yaourt|jogurt|kefir|\bskyr\b|\bbeer\b|bier\b|\bbière\b|cerveza|\bpiwo\b|\bcoffee\b|kaffee\b|\bespresso\b|\btea\b/ },

  // Sugar and spreads.
  { id: 'powderedSugar', group: 'baking', grams: 120, pattern: /(powdered|icing|confectioners'?) sugar|puderzucker|sucre glace|az[uú]car (glas|en polvo|impalpable)|cukier puder/ },
  { id: 'brownSugar', group: 'baking', grams: 220, pattern: /brown sugar|brauner zucker|cassonade|sucre roux|az[uú]car moren|cukier brązowy|muscovado/ },
  { id: 'sugar', group: 'baking', grams: 200, pattern: /sugar|zucker|sucre|az[uú]car|cukier/ },
  { id: 'peanutButter', group: 'nuts', grams: 258, pattern: /peanut butter|erdnuss(butter|mus)|beurre de cacahu|(mantequilla|crema) de cacahuete|masło orzechowe/ },
  { id: 'nutButter', group: 'nuts', grams: 250, pattern: /(almond|cashew|nut|seed|sunflower) butter|(mandel|cashew|nuss)mus\b|purée d'amande|crema de almendra/ },

  // Nuts, before the flours: ground, they are one. Before butter: they are listed by kind.
  { id: 'almonds', group: 'nuts', grams: 143, prepared: { sliced: 92, slivered: 108, ground: 95 }, pattern: /almond|mandel|amande|almendra|migdał/ },
  { id: 'hazelnuts', group: 'nuts', grams: 135, prepared: { chopped: 115, ground: 75 }, pattern: /hazelnut|filbert|haseln[uü]ss|(?<!beurre )noisette|avellana|orzechy laskowe/ },
  { id: 'pecans', group: 'nuts', grams: 109, prepared: { halves: 99 }, pattern: /pecan|pekann|noix de pécan|pacana/ },
  { id: 'peanuts', group: 'nuts', grams: 146, pattern: /peanut|erdn[uü]ss|cacahu|orzeszki ziemne/ },
  { id: 'cashews', group: 'nuts', grams: 137, pattern: /cashew|cajou|anacardo|nerkowc/ },
  { id: 'macadamias', group: 'nuts', grams: 134, pattern: /macadamia|makadamia/ },
  { id: 'brazilNuts', group: 'nuts', grams: 133, pattern: /brazil nuts?|paran[uü]ss|noix du brésil|nuez de brasil/ },
  { id: 'pineNuts', group: 'nuts', grams: 135, pattern: /pine nuts?|pinienkern|\bpignons?\b|piñon|piniow/ },
  { id: 'pistachios', group: 'nuts', grams: 123, pattern: /pistach|pistazie|pistacj/ },
  { id: 'walnuts', group: 'nuts', grams: 117, prepared: { ground: 80, halves: 100 }, pattern: /walnut|waln[uü]ss|noix de grenoble|nueces de castilla|orzechy włoskie/ },
  { id: 'nuts', group: 'nuts', grams: 117, prepared: { ground: 75 }, pattern: /\bnuts?\b|\bnüssen?\b|\bnoix\b|\bnueces\b|orzech/ },
  { id: 'sesame', group: 'nuts', grams: 144, pattern: /sesame|sesam|sésamo|sezam/ },
  { id: 'sunflowerSeeds', group: 'nuts', grams: 140, pattern: /sunflower (seeds?|kernels?)|sonnenblumenkerne|graines de tournesol|pipas de girasol|słonecznik/ },
  { id: 'pumpkinSeeds', group: 'nuts', grams: 129, pattern: /pumpkin seeds?|pepitas|kürbiskerne|graines de courge|pestki dyni/ },

  // Fat.
  { id: 'lard', group: 'baking', grams: 205, pattern: /butterschmalz|\bghee\b|clarified butter|beurre clarifié|mantequilla clarificada|masło klarowane|shortening|\blard\b(?! fum)|schmalz\b|saindoux|manteca de cerdo|smalec/ },
  { id: 'margarine', group: 'baking', grams: 227, pattern: /margarin|margaryn/ },
  { id: 'butter', group: 'baking', grams: 227, pattern: /butter|beurre|mantequilla|masło/ },

  // Flour and what else goes into a dough.
  { id: 'breadcrumbs', group: 'baking', grams: 108, prepared: { fresh: 45 }, pattern: /breadcrumb|bread crumb|semmelbrösel|paniermehl|chapelure|pan rallado|bułka tarta/ },
  { id: 'potatoFlour', group: 'baking', grams: 160, pattern: /potato (flour|starch)|kartoffel(mehl|stärke)|fécule de pommes? de terre|(fécula|almidón|harina) de (patata|papa)|(mąka|skrobia) ziemniaczana/ },
  { id: 'cornstarch', group: 'baking', grams: 128, pattern: /cornstarch|corn starch|cornflour|arrowroot|speisestärke|maisstärke|fécule|ma[iï]zena|almidón de ma[ií]z|skrobia/ },
  { id: 'coconut', group: 'baking', grams: 85, pattern: /(shredded|desiccated|flaked) coconut|coconut flakes|kokosraspel|kokosflocken|noix de coco râpée|coco rallado|wiórki kokosowe/ },
  { id: 'coconutFlour', group: 'baking', grams: 128, pattern: /coconut flour|kokosmehl|farine de coco|harina de coco|mąka kokosowa/ },
  { id: 'riceFlour', group: 'baking', grams: 158, pattern: /rice flour|reismehl|farine de riz|harina de arroz|mąka ryżowa/ },
  { id: 'darkRyeFlour', group: 'baking', grams: 128, pattern: /(dark|whole[- ]grain|whole) rye flour|roggenvollkornmehl/ },
  { id: 'ryeFlour', group: 'baking', grams: 102, pattern: /rye flour|roggenmehl|farine de seigle|harina de centeno|mąka żytnia/ },
  { id: 'oatFlour', group: 'baking', grams: 104, pattern: /oat flour|hafermehl|farine d'avoine|harina de avena|mąka owsiana/ },
  { id: 'chickpeaFlour', group: 'baking', grams: 92, pattern: /chick ?pea flour|gram flour|\bbesan\b|kichererbsenmehl|farine de pois chiches?|harina de garbanzos?|mąka z ciecierzycy/ },
  { id: 'soyFlour', group: 'baking', grams: 84, pattern: /soya? flour|sojamehl|farine de soja|harina de soja|mąka sojowa/ },
  { id: 'barleyFlour', group: 'baking', grams: 148, pattern: /barley flour|gerstenmehl|farine d'orge|harina de cebada|mąka jęczmienna/ },
  { id: 'cornFlour', group: 'baking', grams: 117, pattern: /corn flour|masa harina|maismehl|farine de maïs|harina de ma[ií]z|mąka kukurydziana/ },
  { id: 'wholeCornmeal', group: 'baking', grams: 122, pattern: /(whole[- ]grain|stone[- ]ground) (yellow |white )?(cornmeal|corn meal)|vollkorn-?maisgrie(ß|ss)/ },
  { id: 'cornmeal', group: 'baking', grams: 157, pattern: /cornmeal|corn meal|polenta|maisgrie(ß|ss)/ },
  { id: 'semolina', group: 'baking', grams: 167, pattern: /semolina|grie(ß|ss)(?!\p{L})|\bsemoule fine\b|sémola|\bsemola\b|kasza manna/u },
  { id: 'flour', group: 'baking', grams: 125, pattern: /flour|mehl|farine|harina|mąka/ },
  { id: 'cocoa', group: 'baking', grams: 86, pattern: /cocoa|kakao|\bcacao\b/ },

  // Grains and pulses, dry unless the recipe says cooked.
  { id: 'steelCutOats', group: 'grains', grams: 156, pattern: /steel[- ]cut oats|hafergrütze/ },
  { id: 'oats', group: 'grains', grams: 81, pattern: /\boats\b|oatmeal|haferflocken|flocons d'avoine|avena|płatki owsiane/ },
  { id: 'wildRice', group: 'grains', grams: 160, prepared: { cooked: 164 }, pattern: /wild rice|wildreis|riz sauvage/ },
  { id: 'brownRice', group: 'grains', grams: 185, prepared: { cooked: 202 }, pattern: /brown (\w+ )?rice|vollkornreis|naturreis|riz (complet|brun)|arroz integral|brązowy ryż/ },
  { id: 'rice', group: 'grains', grams: 185, prepared: { cooked: 158 }, pattern: /\brice\b|reis\b|\briz\b|\barroz\b|\bryż/ },
  { id: 'lentils', group: 'grains', grams: 192, prepared: { cooked: 198 }, pattern: /lentils?\b|linsen\b|lentilles|lentejas|soczewic/ },
  { id: 'quinoa', group: 'grains', grams: 170, prepared: { cooked: 185 }, pattern: /quinoa|komosa/ },
  { id: 'couscous', group: 'grains', grams: 173, prepared: { cooked: 157 }, pattern: /couscous|cuscús|kuskus/ },
  { id: 'bulgur', group: 'grains', grams: 140, prepared: { cooked: 182 }, pattern: /bulg[ua]r|boulgour/ },

  // Fruit and vegetables that weigh much the same however they are used.
  { id: 'raisins', group: 'fruit', grams: 145, pattern: /raisins?\b|sultana|rosinen|sultaninen|korinthen|\bpasas\b|rodzynk/ },
  { id: 'blueberries', group: 'fruit', grams: 148, prepared: { dried: null }, pattern: /blueberr(y|ies)|heidelbeer|blaubeer|myrtille|arándanos? azul|borówk/ },
  { id: 'raspberries', group: 'fruit', grams: 123, prepared: { dried: null }, pattern: /raspberr(y|ies)|himbeer|framboise|frambuesa|malin(y|a|ami)?\b/ },
  { id: 'blackberries', group: 'fruit', grams: 144, prepared: { dried: null }, pattern: /blackberr(y|ies)|brombeer|\bmûres?\b|zarzamora|jeżyn/ },
  { id: 'strawberries', group: 'fruit', grams: 152, prepared: { dried: null, sliced: 166 }, pattern: /strawberr(y|ies)|erdbeer|fraises?\b|fresas?\b|truskawk/ },
  { id: 'peas', group: 'fruit', grams: 134, prepared: { dried: null, cooked: 160 }, pattern: /\bpeas\b|(?<!kicher)(?<!splitter)(?<!schäl)erbsen\b|petits pois|guisantes|zielony groszek/ },
];

/** Not looked at in the fruit rows: a powder, a purée, or something sprouted, tinned or made into soup. */
const CHANGED_FOOD = /powder|pulver|poudre|polvo|pur[eé]e|püree|coulis|canned|\bdosen?\b|sprouted|sprossen|soup|suppe|chick ?peas|black[- ]eyed|split peas/;
const NAMED_BY_POWDER = new Set(['almonds', 'cocoa', 'sugar', 'powderedSugar', 'peanutButter']);

export interface CupListEntry { id: string; group: CupGroup; grams: Weight; prepared?: CupRule['prepared'] }

/** The list as Admin → System shows it. */
export const CUP_LIST: CupListEntry[] = RULES
  .filter((rule, i) => RULES.findIndex((r) => r.id === rule.id) === i)
  .map(({ id, group, grams, prepared }) => ({ id, group, grams, ...(prepared ? { prepared } : {}) }));

function ruleFor(name: string): CupRule | null | undefined {
  if (OTHER_FOODS.some((pattern) => pattern.test(name))) return null;
  const rule = RULES.find((r) => r.pattern.test(name));
  if (rule && rule.grams !== 'ml' && !NAMED_BY_POWDER.has(rule.id) && CHANGED_FOOD.test(name)) return null;
  return rule;
}

/** "sugar-free jam", "laktosefreie Milch", "sans sucre": what is not in it says nothing about its weight. */
const WITHOUT = /\p{L}+[- ]free(?!\p{L})|\p{L}+frei(e[rsnm]?)?(?!\p{L})|(?<!\p{L})(no|without|ohne|sans|sin|bez)( added)? \p{L}+( added)?/gu;
/** "Thunfisch in Öl", "Ananas mit Saft" are not liquids. */
const LIES_IN = /\s\(?(packed )?(in|with|mit|avec|con|au jus)\s.*$/;
/** "butter or oil": the first is what the amount is for. */
const OR_ELSE = /\s(or|oder|ou|lub|o)\s.*$/;

export interface CupMatch {
  id: string;
  /** The preparation whose number was used, or null for the entry's own. */
  prepared: Preparation | null;
  /** null: it is on the list, but prepared in a way only the AI can weigh. */
  weight: Weight | null;
}

/** Which entry an ingredient is, or null when the list does not know it. */
export function cupEntry(name: string, details = ''): CupMatch | null {
  const plain = name.toLowerCase().replace(WITHOUT, ' ').replace(LIES_IN, '');
  const first = ruleFor(plain.replace(OR_ELSE, ''));
  const rule = first === undefined ? ruleFor(plain) : first;
  if (!rule) return null;
  const how = `${plain} ${details.toLowerCase()}`;
  const prepared = (Object.keys(PREPARATIONS) as Preparation[])
    .find((p) => rule.prepared && p in rule.prepared && PREPARATIONS[p].test(how)) ?? null;
  return { id: rule.id, prepared, weight: prepared ? rule.prepared![prepared]! : rule.grams };
}

/**
 * Grams in a cup of it, 'ml' when it is a liquid, or null when the list does
 * not know it: only then does the AI's estimate count.
 */
export function cupWeight(name: string, details = ''): Weight | null {
  return cupEntry(name, details)?.weight ?? null;
}

// ─── Amounts in cups ─────────────────────────────────────────────────────────

const FRACTIONS = '½¼¾⅓⅔⅛⅜⅝⅞';
/** A quantity as recipes write it: 1 ½, 1 1/2, 1/2, ½, 1.5, 1,5. Shared with src/lib/amounts.ts. */
export const QUANTITY = `\\d+\\s*[${FRACTIONS}]|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|[${FRACTIONS}]|\\d+(?:[.,]\\d+)?|\\.\\d+`;

export const CUP_WORDS = { en: ['cup', 'cups', 'c'], de: ['tasse', 'tassen'], fr: ['tasse', 'tasses'], es: ['taza', 'tazas'] };
/** A Polish glass is a cup measure of its own, 250 ml. */
export const GLASS_WORDS = { pl: ['szklanka', 'szklanki', 'szklanek'] };

const IN_CUPS = new RegExp(
  `^\\s*(?:${QUANTITY})(?:\\s*[-–]\\s*(?:${QUANTITY}))?\\s*(?:${[...Object.values(CUP_WORDS), ...Object.values(GLASS_WORDS)].flat().sort((a, b) => b.length - a.length).join('|')})\\.?(?=$|[\\s,;:()/])`, 'i');

/** An amount that says its grams or millilitres itself is never converted. */
export const saysMetric = (amount: string) => /\d\s*(g|kg|ml|l)\b/i.test(amount);

/**
 * Whether an ingredient is shown better with an estimate it does not have:
 * its amount is in cups and the list does not know it. `cup_grams: null` means
 * the AI was asked and had none ("egg whites").
 */
export function needsCupEstimate(ingredient: { amount?: string | null; name?: string | null; details?: string | null; cup_grams?: number | null }): boolean {
  const amount = ingredient.amount ?? '';
  if (ingredient.cup_grams !== undefined || !ingredient.name?.trim() || saysMetric(amount) || !IN_CUPS.test(amount)) return false;
  return cupWeight(ingredient.name, ingredient.details ?? '') === null;
}
