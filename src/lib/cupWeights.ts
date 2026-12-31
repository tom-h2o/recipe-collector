import type { Ingredient } from '@/types';

/**
 * What a US cup (240 ml) of an ingredient weighs, by its name in any of the
 * app's languages.
 *
 * The numbers are the USDA's own weighings (FoodData Central, SR Legacy, April
 * 2018, food_portion.csv; checked 2026-12-31), except coconut flour, which is
 * King Arthur Baking's. `cupWeights.test.ts` holds them: do not add or change
 * one without a source.
 *
 * The list is for what weighs much the same in every kitchen. What depends on
 * how it is cut (peppers, onions, mushrooms, chicken) is left off it on
 * purpose: the AI, which reads the preparation too, estimates that once when
 * the recipe is read (`cup_grams`, CUP_WEIGHT_RULE in api/_lib/prompts.ts).
 * The list always wins over that estimate.
 */

/** 'ml': a liquid, measured rather than weighed. null: something else with a listed name in it. */
type CupWeight = number | 'ml' | null;

/** The first pattern that fits decides, so the more specific one stands first. */
const CUP_WEIGHTS: [RegExp, CupWeight][] = [
  // Something else with a listed ingredient in its name: butternut squash is
  // not butter, sugar snap peas not sugar, flour tortillas not flour.
  [/butternut|butternuss|butter ?beans?|butterbohne|butter lettuce|butter crackers?|butterkeks|sugar ?snap|snap peas|zuckerschote|zuckererbse|zuckermais|tortilla|tortell?ini|ravioli|noodle|nudel|nouille|fideo|makaron|rice (paper|cakes?|crackers?|krispies|cereal)|puffed rice|puffreis|reis(papier|waffel)|cauliflower rice|blumenkohlreis|panko/, null],
  [/milk powder|powdered milk|dry milk|milchpulver|lait en poudre|leche en polvo|mleko w proszku|(cocoa|cacao) nibs|kakaonibs|water chestnut|wasserkastanie|instant rice|nutmeg|muskatnuss|noix de muscade|nuez moscada|noix de coco(?! râpée)/, null],

  // Dairy that is weighed, before the liquids.
  [/cream cheese|frischkäse|queso crema|fromage frais|serek śmietankowy/, 232],
  [/cottage cheese|hüttenkäse|körniger frischkäse|requesón|serek wiejski/, 225],
  [/ricotta/, 246],

  // Two with "milk" in the name that are not.
  [/(chocolate|butterscotch) (chips|chunks|morsels)|schokotropfen|schokoladenstückchen|schokodrops|pépites de chocolat|chispas de chocolate|krople czekoladowe/, 170],
  [/milchreis|risotto|arborio|carnaroli|sushi ?rice|sushireis|short[- ]grain rice|rundkornreis|riz rond/, 200],

  // Liquids: buttermilk is not butter, coconut milk not coconut. Whole words
  // where a food begins like one: watermelon, Weintrauben, laitue, aguacate.
  [/milk|milch|\blait\b|\bleche\b|mleko|maślanka|\bwater\b|coconut water|wasser\b|\beau\b|\bagua\b|\bwoda\b|\boil\b|öl\b|\bhuile\b|\baceite\b|\bolej\b|\bcream\b|sahne|\bcr[eè]me\b|\bnata\b|śmietan|juice|saft\b|\bjus\b|\bzumo\b|\bsok\b|\bbroth\b|\bstock\b|brühe|fond\b|\bcaldo\b|bulion|\bwine\b|(?<!sch)wein\b|\bvin\b|\bvino\b|\bwino\b|vinegar|essig\b|vinaigre|vinagre|\bocet\b|syrup|sirup|\bsirop\b|jarabe|\bhoney\b|honig\b|\bmiel\b|miód|yog[h]?urt|joghurt|yaourt|jogurt/, 'ml'],

  // Baking.
  [/(powdered|icing|confectioners'?) sugar|puderzucker|sucre glace|az[uú]car glas|cukier puder/, 120],
  [/brown sugar|brauner zucker|rohrzucker|cassonade|sucre roux|az[uú]car moren|cukier brązowy|muscovado/, 220],
  [/sugar|zucker|sucre|az[uú]car|cukier/, 200],
  [/peanut butter|erdnuss(butter|mus)|beurre de cacahu|mantequilla de cacahuete|masło orzechowe/, 258],
  [/(almond|cashew) butter|mandelmus|cashewmus|purée d'amande|crema de almendra/, 250],
  [/butter|beurre|mantequilla|masło/, 227],
  [/almond flour|almond meal|ground almonds|gemahlene mandeln|mandelmehl|poudre d'amande|amandes en poudre|harina de almendra|almendra molida|mielone migdały/, 95],
  [/ground (hazel)?nuts|gemahlene (hasel)?nüsse|noisettes en poudre|avellanas? molida/, 75],
  [/breadcrumb|bread crumb|semmelbrösel|paniermehl|chapelure|pan rallado|bułka tarta/, 108],
  [/cornstarch|corn starch|cornflour|arrowroot|speisestärke|maisstärke|fécule|ma[iï]zena|almidón de ma[ií]z|skrobia/, 128],
  [/shredded coconut|desiccated coconut|coconut flakes|kokosraspeln|kokosflocken|noix de coco râpée|coco rallado|wiórki kokosowe/, 85],
  [/coconut flour|kokosmehl|farine de coco|harina de coco|mąka kokosowa/, 128],
  [/rice flour|reismehl|farine de riz|harina de arroz|mąka ryżowa/, 158],
  [/rye flour|roggenmehl|farine de seigle|harina de centeno|mąka żytnia/, 102],
  [/oat flour|hafermehl|farine d'avoine|harina de avena|mąka owsiana/, 104],
  [/cornmeal|corn meal|polenta|maisgrieß|maismehl|farine de maïs|harina de ma[ií]z|mąka kukurydziana/, 157],
  [/semolina|weizengrieß|\bgrieß\b|\bsemoule fine\b|sémola|\bsemola\b|kasza manna/, 167],
  [/flour|mehl|farine|harina|mąka/, 125],
  [/steel[- ]cut oats/, 156],
  [/\boats\b|oatmeal|haferflocken|flocons d'avoine|avena|płatki owsiane/, 81],
  [/cocoa|kakao|\bcacao\b/, 86],

  // Rice, and dry grains and pulses; cooked ones weigh something else.
  [/cooked (\w+ )?rice|rice, cooked|gekochter (\S+)?reis|riz cuit|arroz cocido|ugotowany ryż/, 158],
  [/wild rice|wildreis|riz sauvage/, 160],
  [/\brice\b|reis\b|\briz\b|\barroz\b|\bryż/, 185],
  [/cooked|canned|gekocht|\bdosen?\b|\bcuit|cocid|gotowan|sprouted|soup|suppe/, null],
  [/lentils?\b|linsen|lentilles|lentejas|soczewic/, 192],
  [/quinoa|komosa/, 170],
  [/couscous|cuscús|kuskus/, 173],
  [/bulg[ua]r|boulgour/, 140],

  // Cheese as recipes measure it: grated, or crumbled.
  [/parmesan|parmigiano|parmezan/, 100],
  [/\bfeta\b/, 150],
  [/blue cheese|blauschimmelkäse|gorgonzola/, 135],
  [/fromage blanc|cheesecake|käsekuchen/, null],
  [/cheese|käse|cheddar|mozzarella|gruy[eè]re|emmentaler|fromage|queso|\bser\b/, 113],

  // Nuts and seeds. Plain "almonds" stand between sliced (92) and whole (143).
  [/doughnut|donut|chestnut|kastanie/, null],
  [/(sliced|flaked) almonds|almonds, (sliced|flaked)|mandelblättchen|gehobelte mandeln|amandes effilées|almendras? (laminada|fileteada)|płatki migdałow/, 92],
  [/pecan|pekann|noix de pécan|pacana/, 109],
  [/peanuts?\b|erdn[uü]ss|cacahu|orzeszki ziemne/, 146],
  [/cashew|cajou|anacardo|nerkowc/, 137],
  [/pine nuts?|pinienkern|\bpignons?\b|piñon|piniow/, 135],
  [/pistach|pistazie|pistacj/, 123],
  [/walnut|hazelnut|almond|\bnuts\b|nüsse|mandeln|\bnoix\b|noisette|amande|nueces|avellana|almendra|orzech/, 120],
  [/sesame seeds?|sesam(samen|saat|körner)?\b|graines de sésame|(semillas de )?sésamo|nasiona sezamu/, 144],
  [/sunflower (seeds?|kernels?)|sonnenblumenkerne|graines de tournesol|pipas de girasol|słonecznik/, 140],
  [/pumpkin seeds?|pepitas|kürbiskerne|graines de courge|pestki dyni/, 129],

  // Fruit and vegetables that weigh much the same however they are used; jam,
  // sauce, powder and dried fruit are something else.
  [/raisins?\b|sultana|rosinen|sultaninen|korinthen|\bpasas\b|rodzynk/, 145],
  [/\bjam\b|jelly|preserves|konfitüre|marmelade|gelee|confiture|mermelada|dżem|powder|pulver|poudre|polvo|sauce|soße|coulis|pur[eé]e|püree|dried|getrocknet|séch|\bsec[oa]s?\b|suszon/, null],
  [/blueberr|heidelbeer|blaubeer|myrtille|arándanos? azul|borówk/, 148],
  [/raspberr|himbeer|framboise|frambuesa|malin(y|a|ami)?\b/, 123],
  [/blackberr|brombeer|\bmûres?\b|zarzamora|jeżyn/, 144],
  [/strawberr|erdbeer|fraises?\b|fresas?\b|truskawk/, 152],
  [/chick ?peas?|chick peas|black[- ]eyed|split peas|kichererbse|splittererbse|schälerbse/, null],
  [/\bpeas\b|erbsen\b|petits pois|guisantes|zielony groszek/, 134],
];

/**
 * Grams in a cup of it, 'ml' when it is a liquid, or null when the list does
 * not know it: only then does the AI's estimate count.
 */
export function cupWeight(name: string): CupWeight {
  // "Thunfisch in Öl" is not oil: what something lies in says nothing about it.
  const lower = name.toLowerCase().replace(/\s\(?(packed )?in\s.*$/, '');
  return CUP_WEIGHTS.find(([pattern]) => pattern.test(lower))?.[1] ?? null;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The rows of an editor as they are saved: an estimate was made for one
 * ingredient, so it goes when its row is now another one ("red pepper" typed
 * over with "spinach"). Compared on saving, not while typing, so a name
 * changed and changed back keeps its weight.
 */
export function keepCupEstimates(rows: Ingredient[], loaded: Ingredient[]): Ingredient[] {
  return rows.map((row) => {
    if (!('cup_grams' in row)) return row;
    const { cup_grams, ...rest } = row;
    return cup_grams && loaded.some((was) => was.cup_grams === cup_grams && sameName(was.name, row.name)) ? row : rest;
  });
}
