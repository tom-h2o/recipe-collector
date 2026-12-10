/**
 * Food facts the jar in About Speisekammer tells when it is opened (AboutSheet).
 *
 * Each was checked before it went in; six against sources (Weck, the orange
 * carrot, saffron, the tomato pills, the potatoes on Columbia, bees and
 * honey), where the popular version of two turned out wrong: it was tomato
 * pills that were sold as medicine, not ketchup, and the potato was not the
 * first vegetable grown in space. Add only what holds as worded.
 *
 * The last entry is not a fact but the maker's signature; one in the list, so
 * it turns up rarely.
 */
import { msg } from '@/i18n';

export const SIGNATURE = msg('Preserved with love by Thomas.');

export const FOOD_FACTS: string[] = [
  msg('In German, preserving in jars is called “einwecken”, after the Weck company, which made the preserving jar popular around 1900.'),
  msg('Botanically, bananas are berries and strawberries are not.'),
  msg('Peanuts are not nuts but legumes, like peas and beans.'),
  msg('Honey practically never spoils: stored well, it keeps for centuries.'),
  msg('Carrots used to be purple or yellow. The orange kind only became common through breeding in the Netherlands.'),
  msg('Broccoli, cauliflower, Brussels sprouts, kale and kohlrabi are all the same plant species, bred differently.'),
  msg('Vanilla is the fruit of an orchid.'),
  msg('One gram of saffron takes 150 flowers or more, picked by hand.'),
  msg('Spiciness is not a taste but a pain signal: chilli triggers the same nerves as heat.'),
  msg('In the 1830s, pills made from tomato extract were sold as medicine in the United States.'),
  msg('Apples float because about a quarter of their volume is air.'),
  msg('Rhubarb is a vegetable, not a fruit.'),
  msg('White chocolate contains no cocoa solids, only cocoa butter.'),
  msg('Most wasabi served outside Japan is horseradish dyed green.'),
  msg('Cashews grow outside the fruit: each one hangs beneath a cashew apple.'),
  msg('In 1995, potatoes were grown aboard the Space Shuttle Columbia: five small tubers formed in orbit.'),
  msg('In the Middle Ages pepper was so valuable that rents and debts were paid with it.'),
  msg('A cucumber is about 95 percent water.'),
  msg('Too much nutmeg is poisonous: a few teaspoons are enough to make you ill.'),
  msg('In parts of Europe, tomatoes were long thought to be poisonous and were grown as ornamental plants.'),
  msg('A pineapple plant takes about two years to produce a single fruit.'),
  msg('Almonds are not nuts but the seeds of a stone fruit, closely related to the peach.'),
  msg('Captain Cook took sauerkraut on his voyages to protect his crew from scurvy.'),
  msg('Tomatoes, cucumbers, peppers and pumpkins are botanically fruits.'),
  msg('A wheel of Parmigiano Reggiano weighs about 40 kilograms and matures for at least twelve months.'),
  msg('It takes around 20 litres of milk to make one kilogram of butter.'),
  msg('Popcorn pops because the water inside the kernel turns to steam.'),
  msg('Cinnamon is the dried bark of a tree.'),
  msg('Capers are pickled flower buds.'),
  msg('For 500 grams of honey, bees visit around two million flowers.'),
  msg('Birds cannot feel the heat of chilli, so they spread its seeds.'),
  msg('Onions make you cry because cutting them releases a gas that irritates the eyes.'),
  msg('The word “salary” goes back to the Latin word for salt.'),
  msg('Artichokes are the flower buds of a thistle.'),
  SIGNATURE,
];

/** A random entry, never the one shown last. `random` is injectable for tests. */
export function nextFact(last: number, random: () => number = Math.random): { index: number; text: string } {
  let index = Math.floor(random() * FOOD_FACTS.length);
  if (index === last) index = (index + 1) % FOOD_FACTS.length;
  return { index, text: FOOD_FACTS[index] };
}
