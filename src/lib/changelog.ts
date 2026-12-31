/**
 * What's new, newest first.
 *
 * Lives in the codebase rather than the database so an entry ships in the same
 * commit as the change it describes — a release note that can drift from what
 * was actually deployed is worse than none.
 *
 * `id` orders the releases and must stay sortable as a plain string: "seen" is
 * stored as the newest id the reader has acknowledged, and anything greater is
 * unread. Never reuse or re-order ids. It looks like a date but is not one:
 * several releases went out on one day, each needed a greater id, so the ids
 * ran ahead of the calendar (2027-01-02 on 2026-12-06). They cannot be moved
 * back, or a reader who has seen the greatest would never see the next.
 *
 * `date` is the day the release shipped, and the one shown. Write today's date
 * on a new entry; the id is simply one more than the previous id.
 *
 * Titles and items are English and marked with msg(); WhatsNew translates
 * them where they are shown (German in src/i18n/de/admin.ts).
 */
import { msg } from '@/i18n';

export interface ReleaseNote {
  /** YYYY-MM-DD in form only: the order of releases, compared as a string. Never shown. */
  id: string;
  /** YYYY-MM-DD: the day the release shipped. This is what the reader sees. */
  date: string;
  title: string;
  /** Written for someone who uses the app, not someone who reads the diff. */
  items: string[];
}

export const RELEASES: ReleaseNote[] = [
  {
    id: '2027-02-13',
    date: '2026-12-31',
    title: msg('Cups in grams, for more ingredients'),
    items: [
      msg('When a new recipe is read in, the AI estimates what a cup of diced pepper or sliced mushrooms weighs. You see grams, marked “AI estimate”, so you know it is a rough guide.'),
      msg('Flour, sugar, rice, cheese, nuts, lentils and many more use a fixed list, now checked against the weights of the US Department of Agriculture. Rice flour, cornstarch and brown sugar were a little too light.'),
      msg('It also matters how something is prepared: ground almonds weigh less than whole ones, cooked rice less than dry, and chickpea or potato flour is no longer weighed like wheat flour.'),
    ],
  },
  {
    id: '2027-02-12',
    date: '2026-12-30',
    title: msg('Many small repairs'),
    items: [
      msg('A recipe from a connected account stays in the language you chose for it, on this device.'),
      msg('Amounts with thousands, fractions and ranges are scaled and converted correctly, and cook mode reads times like “1½ hours”.'),
      msg('The app no longer reloads for an update while you are writing or cooking.'),
      msg('A new photo chosen while editing a recipe becomes its cover, and a recipe edited in the list is up to date in the planner too.'),
    ],
  },
  {
    id: '2027-02-11',
    date: '2026-12-30',
    title: msg('Shared recipes arrive in your language'),
    items: [
      msg('Read a recipe in German and send it to someone: once they accept, it opens in German for them too. They can switch the language at any time, and yours stays as it is.'),
    ],
  },
  {
    id: '2027-02-10',
    date: '2026-12-24',
    title: msg('Snow in the Speisekammer'),
    items: [
      msg('Until 6 January the jar wears a red hat, and a little snow falls over your recipes when you open the app.'),
      msg('Not in the mood? Switch off Christmas mood in the account list.'),
    ],
  },
  {
    id: '2027-02-09',
    date: '2026-12-24',
    title: msg('Recipe cards easier to read'),
    items: [
      msg('Portions, time and when you last cooked a recipe are no longer cut off at the foot of its card on a phone.'),
    ],
  },
  {
    id: '2027-02-08',
    date: '2026-12-23',
    title: msg('Editing a recipe, made for the phone'),
    items: [
      msg('Every step has its own field: tap step 5, change it, save. Basics, Ingredients and Instructions are one tap away at the top.'),
      msg('Move steps and ingredients by dragging their handle, and add a new step exactly where it belongs.'),
    ],
  },
  {
    id: '2027-02-07',
    date: '2026-12-23',
    title: msg('One amount in every language'),
    items: [
      msg('An amount is now the same in every language a recipe is shown in. Change it in a translation and the recipe itself changes, with the shopping list and every other language.'),
      msg('Cups, ounces and pounds are shown in grams or millilitres, marked with ≈, with the amount as the recipe writes it underneath. Spoons stay spoons. Settings → General → Amounts shows them as written instead.'),
    ],
  },
  {
    id: '2027-02-06',
    date: '2026-12-22',
    title: msg('Translations you can correct'),
    items: [
      msg('While a recipe is shown in a translation, Edit translation in the ⋯ menu changes its title, description, ingredients and steps in that language. The original stays as it is.'),
    ],
  },
  {
    id: '2027-02-05',
    date: '2026-12-19',
    title: msg('Dishes keep their shape'),
    items: [
      msg('A dish with a shape of its own, like Franzbrötchen, is now described so that new paintings keep it instead of turning it into something more familiar.'),
    ],
  },
  {
    id: '2027-02-04',
    date: '2026-12-19',
    title: msg('Scenes that suit the dish'),
    items: [
      msg('A new painting of a dish is set where it belongs: cookies cool on a rack or wait for afternoon coffee, and noodles no longer come fresh from the oven.'),
    ],
  },
  {
    id: '2027-02-03',
    date: '2026-12-19',
    title: msg('A cleaner close button'),
    items: [
      msg('The button that closes a recipe is now a plain round disc, without the uneven edges it had.'),
    ],
  },
  {
    id: '2027-02-02',
    date: '2026-12-19',
    title: msg('Cooked'),
    items: [
      msg('Mark the days you cooked a recipe: it shows when you last made it and how often, and the list can show what you have not cooked for a while.'),
    ],
  },
  {
    id: '2027-01-31',
    date: '2026-12-15',
    title: msg('Paintings load faster'),
    items: [
      msg('Paintings are now stored about four times smaller, so recipes with a painting open faster on your phone.'),
    ],
  },
  {
    id: '2027-01-30',
    date: '2026-12-14',
    title: msg('Sent recipes keep their photos'),
    items: [
      msg('A recipe someone sends you, alone or in a collection, now arrives with all its photos, not only the cover.'),
      msg('Saving a connected account\'s recipe to your own takes its photos too.'),
      msg('A recipe\'s cover is now always among its photos, so you can switch back to it from a painting.'),
      msg('Deleting a photo from your recipe no longer removes it from the copies you have sent.'),
    ],
  },
  {
    id: '2027-01-29',
    date: '2026-12-14',
    title: msg('Paintings: clearer, and a cover of your own'),
    items: [
      msg('A recipe\'s paintings now have their own overview, which keeps the large picture in view while you look through the styles.'),
      msg('A style still on its way says it arrives by tomorrow. Paint now paints it at once.'),
      msg('Switching scenes is instant and paints nothing. Deleting a scene or a picture can be undone for a few seconds.'),
      msg('Use as cover works for photos and paintings, and everyone who sees a recipe chooses their own cover.'),
      msg('Surprise me is now called Creative, with New idea for another one.'),
      msg('A painting always shows its style.'),
      msg('Settings explain every style, with its epoch and best-known painters, and Random gives every recipe a style of its own.'),
    ],
  },
  {
    id: '2027-01-28',
    date: '2026-12-13',
    title: msg('Pictures in the style you like'),
    items: [
      msg('Choose how the painted pictures of dishes look to you, in Settings → General → Style of your pictures: Baroque, Impressionism, Post-Impressionism, Cubism, Pop Art, Modern or Surprise me.'),
      msg('A recipe can show another style just for you: tap Pictures in every style among its photos and choose Use for this recipe. Back to my style undoes it. What you choose changes only what you see.'),
      msg('New scene paints the dish anew, from another angle. The earlier scenes stay under Other scenes, and you can choose one again.'),
      msg('Every picture is kept: a picture painted again keeps the one before it, and Show this one brings it back.'),
    ],
  },
  {
    id: '2027-01-27',
    date: '2026-12-13',
    title: msg('Talk to an AI while you cook'),
    items: [
      msg('⋯ → Copy for an AI chat copies the recipe as you see it, scaled and translated. Paste it into a chat with Claude or another assistant and ask while you cook.'),
    ],
  },
  {
    id: '2027-01-26',
    date: '2026-12-12',
    title: msg('Earlier pictures are kept'),
    items: [
      msg('⋯ → New picture keeps the picture made before among the photos. Tap it there to make it the cover again.'),
      msg('Delete the newest picture, and the one before it comes back.'),
    ],
  },
  {
    id: '2027-01-25',
    date: '2026-12-12',
    title: msg('Dishes painted as a still life'),
    items: [
      msg('New pictures of dishes are painted like an old still life, each dish on a table of its own, in a light of its own.'),
      msg('Pictures made before stay as they are. ⋯ → New picture paints a new one.'),
    ],
  },
  {
    id: '2027-01-24',
    date: '2026-12-12',
    title: msg('Cook mode cooks what you see'),
    items: [
      msg('Cook mode now uses the servings you chose in the recipe. It used to go back to the original amounts.'),
      msg('Temperatures in cook mode are shown in your unit (°C or °F), and a translated recipe keeps its translated title.'),
      msg('Scaling handles amounts like ½ TL, 1 1/2 EL and 1,5 kg correctly: before, doubling 1/2 gave 2/4 and doubling 1,5 kg gave 2,10 kg.'),
    ],
  },
  {
    id: '2027-01-23',
    date: '2026-12-12',
    title: msg('Drawings with their ingredients'),
    items: [
      msg('A drawing of a dish now shows one or two of the ingredients that make it, beside it: a bar of chocolate next to a chocolate mousse, cinnamon sticks next to cinnamon biscuits.'),
      msg('Drawings made before stay as they are. ⋯ → Draw again makes a new one with them.'),
    ],
  },
  {
    id: '2027-01-22',
    date: '2026-12-12',
    title: msg('Send to people you know'),
    items: [
      msg('Sending a recipe or a collection now starts with the people you have shared with before, by name. Tap one and send, no address to type.'),
      msg('Someone appears there once they have accepted something from you, or you from them.'),
      msg('Give a person a name of your own, or stop suggesting them, right in the send window.'),
    ],
  },
  {
    id: '2027-01-21',
    date: '2026-12-12',
    title: msg('Notices at the bottom'),
    items: [
      msg('Notices now appear at the bottom of the screen, above the tab bar, instead of over the top corner, where they could hide a close button.'),
      msg('Only one shows at a time. Tap its ✕ or swipe it down to dismiss it sooner.'),
      msg('Creating a drawing now shows in the recipe’s photos while it is being made. If you close the recipe first, a notice tells you when it is ready.'),
    ],
  },
  {
    id: '2027-01-20',
    date: '2026-12-12',
    title: msg('Send a whole collection'),
    items: [
      msg('Open a collection and tap the paper plane to send it to someone by email, like a single recipe.'),
      msg('It arrives in their inbox with its cover. Accepting it gives them the collection with copies of your recipes in it; recipes they already have are not copied twice.'),
      msg('Cards in the inbox now have their buttons underneath, so nothing runs off a narrow screen.'),
    ],
  },
  {
    id: '2027-01-19',
    date: '2026-12-12',
    title: msg('Speisekammer in handwriting'),
    items: [
      msg('The name at the top is now written in a flowing script, like a label on a preserving jar, and set larger on the phone.'),
    ],
  },
  {
    id: '2027-01-18',
    date: '2026-12-11',
    title: msg('Collections with covers'),
    items: [
      msg('Your collections sit above the filters as cards, each with photos of its recipes, like albums.'),
      msg('Tap the heading “Collections” to fold them away. They stay folded until you open them again.'),
      msg('In a recipe, “Add to a collection” shows every collection with a tick. One tap puts the recipe in or takes it out.'),
    ],
  },
  {
    id: '2027-01-17',
    date: '2026-12-11',
    title: msg('Pieces, loaves and trays'),
    items: [
      msg('A recipe now says what its number counts: servings, pieces, a loaf, a cake, a tray or jars. Cookies say “Makes 50 pieces” instead of “Serves 50”.'),
      msg('The nutrition is per piece, per loaf or per tray to match.'),
      msg('New recipes are read with their unit. You can change it in the editor, next to the number.'),
      msg('Older recipes where this was wrong are being put right.'),
    ],
  },
  {
    id: '2027-01-16',
    date: '2026-12-11',
    title: msg('Photos on the phone'),
    items: [
      msg('Tap a photo in a recipe to see it large. Underneath are two big buttons: use it as the cover, or delete it.'),
      msg('Swipe sideways to go to the next photo.'),
    ],
  },
  {
    id: '2027-01-15',
    date: '2026-12-10',
    title: msg('Plan without a day'),
    items: [
      msg('Not sure yet when you will cook it? The plan now has “No day yet” for dishes whose day is still open.'),
      msg('They go on the shopping list like the rest of the week, and you give them a day later: ⋯ → Choose a day.'),
      msg('Adding a recipe to the plan, you can choose “No day yet” instead of a day.'),
    ],
  },
  {
    id: '2027-01-14',
    date: '2026-12-10',
    title: msg('Asking about a recipe'),
    items: [
      msg('Tap a suggestion and you see the whole question: the field now grows with it.'),
      msg('“I’m missing …” and “I only have …” start the question for you: just add the ingredient.'),
      msg('Under “Ask about this recipe” you now see a question that fits the dish.'),
    ],
  },
  {
    id: '2027-01-13',
    date: '2026-12-10',
    title: msg('About Speisekammer'),
    items: [
      msg('Your account list has a new entry, “About Speisekammer”: the jar up close, since when the app exists, who made it, and which version you are running.'),
      msg('The jar is no longer a button in the top bar. Perhaps it is worth a closer look in its new place.'),
    ],
  },
  {
    id: '2027-01-12',
    date: '2026-12-10',
    title: msg('Questions that fit the recipe'),
    items: [
      msg('“Ask about this recipe” now suggests questions that fit the dish, like “No pizza stone?” for a pizza, instead of the same ideas for every recipe. Tap one to put it in the field.'),
      msg('Recipes you add from now on get their questions straight away. Older recipes keep the general ideas until they have been read again.'),
    ],
  },
  {
    id: '2027-01-11',
    date: '2026-12-09',
    title: msg('The steps come right after the ingredients'),
    items: [
      msg('On a phone, an open recipe now shows the steps straight after the ingredients. The calories and nutrients come after the steps.'),
      msg('A recipe without a photo takes up much less room, in the list and when you open it, so more recipes fit on the screen.'),
    ],
  },
  {
    id: '2027-01-10',
    date: '2026-12-08',
    title: msg('An open recipe is a sheet you can pull down'),
    items: [
      msg('On a phone, an open recipe now has rounded corners at the top and a small bar in the middle, like the filters. Pull it down by the bar, or from the top of the recipe, to close it.'),
    ],
  },
  {
    id: '2027-01-09',
    date: '2026-12-08',
    title: msg('Pull down to refresh your recipes'),
    items: [
      msg('At the top of your recipes, pull the list down and let go: it loads again, with a small spinner while it does. A recipe you have just sent from your iPhone shows up straight away.'),
    ],
  },
  {
    id: '2027-01-08',
    date: '2026-12-08',
    title: msg('Bake or cook: the right word for the time'),
    items: [
      msg('A recipe\'s second time now says "Bake" for a cake, bread or biscuits and "Cook" for everything else, in the recipe, on paper and in the editor. In German it used to say "Garen" for every recipe.'),
      msg('Which word is shown follows the recipe\'s "Baking" tag, like the Bake button. If a recipe says the wrong one, add or remove that tag.'),
    ],
  },
  {
    id: '2027-01-07',
    date: '2026-12-07',
    title: msg('Recipes in parts: dough, filling, sauce'),
    items: [
      msg('When a recipe is made in parts, its ingredients are now listed under a heading per part, such as "Teig" and "Füllung", in the recipe, in cook mode and when printed.'),
      msg('In cook mode a step for the filling shows the filling\'s butter, not the dough\'s too; where it is not obvious, the part is written next to the ingredient.'),
      msg('New recipes are read in parts when the source has them. In the editor you can give each ingredient its part yourself. Saved recipes whose notes said "für den Teig" or "für die Füllung" have been divided up the same way.'),
    ],
  },
  {
    id: '2027-01-06',
    date: '2026-12-07',
    title: msg('Recipes open full screen on the phone'),
    items: [
      msg('On a phone a recipe now fills the whole screen instead of floating as a card over the list, so there is more room for the recipe itself.'),
      msg('Pull it down from the top to close it, or tap ✕. On a computer nothing changes.'),
    ],
  },
  {
    id: '2027-01-05',
    date: '2026-12-06',
    title: msg('The shopping list knows your pantry'),
    items: [
      msg('When the list is made from your meals, what your pantry already holds is set apart under "In your pantry", even when the names differ ("Mehl" in the pantry, "500 g flour" in a recipe).'),
      msg('The pantry has no amounts, so nothing is dropped: if you need more, tap "Buy after all" and it goes back on the list.'),
      msg('The list is now written in the app\'s language, aisles included, whatever language the recipes are in. A list made before stays as it is until you update it.'),
    ],
  },
  {
    id: '2027-01-04',
    date: '2026-12-06',
    title: msg('The plan, made for the phone'),
    items: [
      msg('On a phone each day of the plan is now a short list: every dish on a line of its own with its whole name, and a button for each meal still empty.'),
      msg('To take a dish off the plan, swipe it to the left or use its ⋯ menu. For a few seconds you can still bring it back with Undo.'),
    ],
  },
  {
    id: '2027-01-03',
    date: '2026-12-06',
    title: msg('The right dates under What\'s new'),
    items: [
      msg('Each entry here now shows the day it came out. Some showed dates that had not happened yet.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2027-01-02',
    date: '2026-12-06',
    title: msg('Planning a meal on the phone'),
    items: [
      msg('Choosing a recipe for the plan no longer brings up the keyboard straight away: the list is in view, and the keyboard comes when you tap the search field.'),
      msg('Recipes tagged for the meal come first, for breakfast those tagged Breakfast, with your favourites at the top. All other recipes follow below.'),
      msg('The list now holds all your recipes and searches all of them, whatever is filtered in your recipe list.'),
      msg('Editing a recipe brings you back to the recipe afterwards, not to the list.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2027-01-01',
    date: '2026-12-02',
    title: msg('Panels you can pull away'),
    items: [
      msg('On a phone, every panel that rises from the bottom can now be pulled down anywhere to close it, once you are at its top. Further down, pulling scrolls back up as before.'),
      msg('The title and the ✕ stay in place while you scroll, so you no longer have to scroll back up to close a long answer.'),
    ],
  },
  {
    id: '2026-12-31',
    date: '2026-12-01',
    title: msg('Ask about a recipe'),
    items: [
      msg('Under the ingredients of every recipe there is now "Ask about this recipe". Missing an ingredient, only have it frozen, a step went wrong? Ask, and the AI answers for this recipe and the servings you have set.'),
      msg('You can ask follow-up questions. The conversation is not saved: it is gone when you close the recipe. Each question counts as one AI call.'),
    ],
  },
  {
    id: '2026-12-30',
    date: '2026-11-30',
    title: msg('Invitations that say whose they are'),
    items: [
      msg('When you choose a password from an invitation or a reset email, the form now shows the email address it is for.'),
      msg('If your phone cannot reach the server for a moment, the app says so instead of calling the link expired, and you can simply try again.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-29',
    date: '2026-11-29',
    title: msg('Bake, not cook'),
    items: [
      msg('A recipe tagged Baking, such as a cake, now has a Bake button in place of Cook. The step-by-step mode behind it is the same.'),
    ],
  },
  {
    id: '2026-12-28',
    date: '2026-11-29',
    title: msg('A finer S on the jar'),
    items: [
      msg('The S on the logo is now drawn like a pen-written letter, with a heavy stroke through the middle and fine curves. To see it on your Home Screen, remove the app there and add it again.'),
    ],
  },
  {
    id: '2026-12-27',
    date: '2026-11-29',
    title: msg('The Vault is now called Recipes'),
    items: [
      msg('The first tab says what is in it: Recipes. A vault no longer fitted an app named after a pantry, with a jar for a logo.'),
      msg('Nothing has moved. Wherever the app said “your vault”, it now says “your recipes”.'),
    ],
  },
  {
    id: '2026-12-26',
    date: '2026-11-29',
    title: msg('A new logo'),
    items: [
      msg('Speisekammer has a new mark: a preserving jar with an S on it, in place of the key. You will see it in the app, in the browser tab and, after adding the app to your Home Screen again, as its icon.'),
    ],
  },
  {
    id: '2026-12-25',
    date: '2026-11-29',
    title: msg('Shared recipes look like the app'),
    items: [
      msg('The page behind a public link is drawn like a recipe inside the app, and fits a phone: the title no longer pushes Cook and Print off the edge.'),
      msg('Long ingredient amounts wrap inside the table instead of pushing the names off the side, in the app too.'),
    ],
  },
  {
    id: '2026-12-24',
    date: '2026-11-28',
    title: msg('First steps, for someone new'),
    items: [
      msg('A short guide shows a new person the first four things: putting the app on the Home Screen, adding a recipe, setting up the iPhone Shortcuts, and where cooking, planning and shopping are.'),
      msg('It opens once by itself while you have no recipes yet, and is always under your account as “First steps”.'),
      msg('The About page has a Back button, lists sharing before planning, and describes connecting accounts as opening your recipes to friends.'),
    ],
  },
  {
    id: '2026-12-23',
    date: '2026-11-28',
    title: msg('“What can I cook?” on a phone'),
    items: [
      msg('The suggestions fit the screen: long recipe names are cut short instead of running off the edge, and each shows two lines of ingredients.'),
      msg('Suggested recipes appear in the language you last read them in, like in your recipe list.'),
      msg('When the keyboard opens, the sheet stays attached and sits on top of it instead of jumping to the middle of the screen.'),
    ],
  },
  {
    id: '2026-12-22',
    date: '2026-11-28',
    title: msg('Search in German and English, and a roomier top bar'),
    items: [
      msg('Search finds recipes in both languages: “eggs” finds a recipe with “Eier”, and “Kartoffeln” one with “potatoes”. New recipes get this at once; older ones as soon as they have been updated.'),
      msg('A recipe you have translated is also found by the words of its translation, in any language.'),
      msg('Tags are found by their German names too: “vegetarisch” finds Vegetarian.'),
      msg('The top bar has a larger name and an Add button that says what it does.'),
      msg('The account sheet opens straight with your name, and the Inbox no longer carries a “Back” link: the first tab is the way back.'),
    ],
  },
  {
    id: '2026-12-21',
    date: '2026-11-28',
    title: msg('A shopping list for the meals you choose, and smoother on a phone'),
    items: [
      msg('Shopping shows the meals your list is for: today and the next 7 days. Untick a meal to leave it off, and set how many portions you are cooking; the amounts on the list follow.'),
      msg('After you change the meals, the page says so and offers “Update list”. Nothing is rebuilt behind your back.'),
      msg('Meals planned for today are now on the list too. They used to be left out.'),
      msg('Bought items move to “Done” at the bottom, where you can put one back or remove them all. Clearing the whole list asks first.'),
      msg('The planner shows the portions of each meal; tap the number to change it.'),
      msg('The shopping page has been redrawn to match the rest of the app.'),
      msg('Typing no longer zooms the page on an iPhone.'),
      msg('A sheet that comes up from the bottom can be closed by pulling it down.'),
      msg('The tabs at the bottom react to the first tap, also right after scrolling.'),
    ],
  },
  {
    id: '2026-12-20',
    date: '2026-11-27',
    title: msg('Speisekammer now speaks German'),
    items: [
      msg('The whole app is available in German as well as English. It follows the language of your phone or computer.'),
      msg('To choose yourself, open Settings → General → Language. The choice is kept on that device.'),
      msg('Your recipes stay in the language they were written in; translating a recipe works as before.'),
    ],
  },
  {
    id: '2026-12-19',
    date: '2026-11-27',
    title: msg('A calmer top bar, and everything about you in one place'),
    items: [
      msg('On a phone, your account is now the last tab at the bottom (“You”). Settings, dark mode, What’s new, feedback and sign-out are all there, so the top bar keeps just Suggest and Add recipe. On a computer the same list opens from your avatar.'),
      msg('You can set your name (You → Your name). Your avatar then shows your initials instead of the first letter of your email address.'),
      msg('Filters: one “Filters” button shows every tag at once, by group. What you choose appears beside it and can be removed with ✕. “Shared” moved to the end of the row.'),
      msg('Collections sit on one line. “+” adds one, and “Edit” lets you rename or delete them, which was not possible on a phone before. Deleting asks first and never deletes recipes.'),
      msg('A recipe can start a new collection right from its own page.'),
      msg('The sort order is a small button beside the search, which gives the search field the room.'),
      msg('“What can I cook?” has been redrawn to match the rest of the app.'),
      msg('Exporting your recipes now asks before it downloads.'),
    ],
  },
  {
    id: '2026-12-18',
    date: '2026-11-27',
    title: msg('Better search, a screen that stays on, and a way to tell us'),
    items: [
      msg('Search finds more: “Kartoffel” now finds “Kartoffeln” and “Kartoffelsuppe”, “Suppe” finds “Kartoffelsuppe”, and results appear while you are still typing a word. Several words work together, and tags are searched too.'),
      msg('In cook mode the screen stays on, so the phone no longer dims and locks while your hands are busy. (In low power mode the phone may still decide otherwise.)'),
      msg('Shopping list: you can add your own items at the top, and “Generate” now keeps them. It used to replace the whole list.'),
      msg('Send feedback: the account menu has a new entry for reporting a fault or sending an idea.'),
      msg('“Save as new recipe” after AI Scale is gone. It did not work, and scaling the same recipe again costs nothing extra.'),
      msg('Speisekammer is by invitation for now, and the sign-in screen says what happens to your data.'),
      msg('After signing in, your recipes are there at once. The list used to look empty until you tapped a filter or searched.'),
    ],
  },
  {
    id: '2026-12-17',
    date: '2026-11-27',
    title: msg('The top bar fits the screen'),
    items: [
      msg('On phones 360 pixels wide, many Android phones among them, the bar at the top no longer runs past the edge of the screen, so the page no longer slides sideways when you swipe.'),
      msg('On phones its buttons sit a little closer together, and on the narrowest ones the app’s name is a little smaller.'),
      msg('On a computer, the buttons at the top no longer stick out past the right edge of the page. To make room for the tabs, Suggest is now a round wand button there, as on a phone.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-16',
    date: '2026-11-26',
    title: msg('Privacy and safety fixes'),
    items: [
      msg('Photos you send from your iPhone are now stored without their hidden details, such as where they were taken.'),
      msg('Signing out now removes the offline copy of your recipes from this device, so the next person to use it cannot see them.'),
      msg('Declining an invitation to connect accounts now really declines it. It used to stay in your inbox.'),
      msg('Connecting accounts now needs a confirmed email address, and recipes sent to you can only be accepted from one.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-15',
    date: '2026-11-26',
    title: msg('Password reset fixed'),
    items: [
      msg('The link in a “reset your password” email now asks for a new password, as it should. It used to sign you straight in without letting you set one.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-14',
    date: '2026-11-25',
    title: msg('One Shortcut for pages and links'),
    items: [
      msg('The Safari Shortcut now takes links from Instagram and other apps too, so one entry in the share sheet does both: in Safari it reads the page you have open, anywhere else it sends the link.'),
      msg('The separate “Send link to Speisekammer” Shortcut is no longer needed, and it appeared in Safari as well. The steps for the combined one are under Settings → iPhone Shortcuts.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-13',
    date: '2026-11-25',
    title: msg('Tidier Settings'),
    items: [
      msg('The tabs in Settings fit on one row of a phone, and the AI models have a tab of their own instead of sitting at the end of General.'),
      msg('The tabs in Settings and on the admin dashboard look like the app’s main tab bar, and work with the arrow keys.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-12',
    date: '2026-11-24',
    title: msg('Recipes from Instagram'),
    items: [
      msg('A third iPhone Shortcut, “Send link to Speisekammer”: on an Instagram post or reel, tap Share and send it. The recipe is read from the post’s caption. Set it up under Settings → iPhone Shortcuts. Links from other apps work too.'),
      msg('An Instagram link pasted into Add recipe → Website works the same way.'),
      msg('Recipes from Instagram keep their photo. Instagram’s picture links stop working after a few days, so Speisekammer now keeps its own copy.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-11',
    date: '2026-11-24',
    title: msg('Ingredients in cook mode'),
    items: [
      msg('Cook mode shows the ingredients each step needs right under it, with amounts. Tap one to tick it off.'),
      msg('The full list has its own Ingredients button. On a phone it slides up from the bottom, so the step stays in view.'),
      msg('The delete confirmation has bigger buttons.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-10',
    date: '2026-11-24',
    title: msg('The iPhone Shortcuts answer at once'),
    items: [
      msg('Sending a picture or a Safari page now says “Got it” as soon as it has arrived, instead of waiting while the recipe is read. The recipe appears among your recipes about a minute later, marked New.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-09',
    date: '2026-11-22',
    title: msg('Filter by more, and combine filters'),
    items: [
      msg('Above your recipes: Diet, Cuisine, Meal, Main ingredient and More each open a menu, so every tag can be filtered by. Pick from several to combine them, for example Vegetarian and Italian.'),
      msg('New tags: German, Chicken, Meat, Fish & Seafood, Pasta, Salad, Casserole and Meal Prep. New recipes get them automatically; for an older one, use ⋯ → Regenerate tags.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-08',
    date: '2026-11-22',
    title: msg('A calmer way to add recipes'),
    items: [
      msg('Adding a recipe starts with a choice: from a website, photos, a PDF or text, or Enter it manually for the full editor.'),
      msg('While a recipe is read, the key opens the vault and puts it in. No more second message in the corner.'),
      msg('Filters and tags have a cleaner look, with icons instead of emoji, and the ingredients on each card are a simple list.'),
      msg('The key now shows in the browser tab.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-07',
    date: '2026-11-22',
    title: msg('Save recipes straight from Safari'),
    items: [
      msg('A second iPhone Shortcut, Save page to Speisekammer: open a recipe in Safari, tap Share and it is saved with its link. It works for sites like REWE and EDEKA that block the link import.'),
      msg('Set it up under Settings → iPhone Shortcuts. It uses the same key as the Photos Shortcut, and needs Allow Running Scripts turned on once in the Shortcuts settings.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-06',
    date: '2026-11-22',
    title: msg('When a website will not share its recipe'),
    items: [
      msg('Some sites, REWE and EDEKA among them, block apps from reading their pages. Instead of "Forbidden" you now see which site it is and three ways that work: paste the text, save the page as a PDF, or use screenshots. The link stays with the recipe.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-05',
    date: '2026-11-22',
    title: msg('Add the iPhone Shortcut with one tap'),
    items: [
      msg('Settings → iPhone Shortcut now has an Add to Shortcuts button. Make your key, copy it, tap the button, and paste the key when the Shortcuts app asks for it. No need to build the Shortcut yourself any more.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-04',
    date: '2026-11-22',
    title: msg('Send recipes straight from your photos'),
    items: [
      msg('With an iPhone Shortcut you can now send recipes from the Photos app: select one or more pictures, tap Share, then Send to Speisekammer. Several pages become one recipe, or one recipe per picture if you prefer. Set it up once under Settings → iPhone Shortcut.'),
      msg('Recipes sent this way are saved straight away. The next time you open the app a banner shows what arrived, each new recipe carries a New badge until you open it, and anything that could not be read is listed with the reason.'),
    ],
  },
  {
    // Ids must increase with each release (see 2026-12-02 below).
    id: '2026-12-03',
    date: '2026-11-22',
    title: msg('Claude does the AI work now, with Gemini standing by'),
    items: [
      msg('Reading recipes from photos, PDFs and web pages, translating, tagging, nutrition and the rest now run on Anthropic\'s Claude.'),
      msg('Photos you take of a cookbook page or a handwritten card go to Claude\'s strongest model, which reads curved pages and handwriting best. Screenshots are recognised (by what the camera records in a photo, and by the shape of a phone screen) and read by the faster model, since their text is already clean.'),
      msg('Google\'s Gemini stays ready behind it: if Claude is busy or unavailable, the same request goes to Gemini straight away, so a problem at one of them no longer stops the app.'),
    ],
  },
  {
    // Ids are compared as strings and must increase with each release, not
    // follow the calendar: an earlier one would count as already read.
    id: '2026-12-02',
    date: '2026-11-21',
    title: msg('One set of AI models for everyone'),
    items: [
      msg('The AI models are now chosen once, for everyone, by the app\'s admin. Choosing your own could put a task on a model this app has no allowance for, and then every call to it failed.'),
      msg('Settings still shows which model each task runs on, and what it actually ran as on your recent calls.'),
    ],
  },
  {
    // After 2026-11-30, not today's date: ids are compared as strings, and an
    // earlier one would count as already read for anyone who saw that release.
    id: '2026-12-01',
    date: '2026-11-21',
    title: msg('Fewer failed imports when Gemini is busy'),
    items: [
      msg('Importing a recipe from a photo or a PDF now waits and tries again when the AI model is busy, as every other AI feature already did. Before, a single busy moment made the import fail straight away.'),
      msg('If the chosen model stays busy or has used up its daily allowance, the app now asks the other model instead of giving up. This works for every AI feature.'),
    ],
  },
  {
    id: '2026-11-30',
    date: '2026-11-21',
    title: msg('Tags, nutrition and translations on the Lite model'),
    items: [
      msg('If you chose the Lite model for tagging, nutrition or translation, those failed every time: the app asked the model to switch its reasoning off in a way newer Gemini models no longer accept. It now asks each model for the lowest reasoning it offers, and falls back to its default if it refuses.'),
    ],
  },
  {
    id: '2026-11-29',
    date: '2026-11-21',
    title: msg('Fixed for iPhone, and clearer recipe cards'),
    items: [
      msg('On an iPhone the header sat behind the clock and the camera, where a tap goes to the phone instead of the app. That is why its buttons did nothing and looked blurred. It now starts just below them, and so do the close buttons of a recipe, cook mode and the photo viewer, and the notices that pop up. The buttons at the foot of cook mode no longer sit on the home bar.'),
      msg('The header is also more solid, so a photo scrolling underneath no longer smears behind its buttons.'),
      msg('Each recipe now has a fine edge and a soft shadow, with more room between them, so it is clear where one recipe ends and the next begins.'),
    ],
  },
  {
    id: '2026-11-28',
    date: '2026-11-20',
    title: msg('A new look: glass'),
    items: [
      msg('The tab bar now floats over the page as a glass capsule, and a tinted pill slides to the tab you choose. On a phone the page runs out softly beneath it. The header, the dropdown menus and the small round buttons that sit on photos are glass too.'),
      msg('Everything you can tap now answers: it fades the moment you touch it and recovers when you let go. Buttons and filters also give a little, and the main green buttons get darker instead of paler.'),
      msg('If your device is set to reduce transparency, the glass becomes solid. If it is set to reduce motion, nothing slides or springs; a tap is still acknowledged by the change in colour.'),
    ],
  },
  {
    id: '2026-11-27',
    date: '2026-11-20',
    title: msg('Translating no longer gets stuck'),
    items: [
      msg('Opening a recipe could start a translation by itself and lock every language until it finished. A translation now only starts when you choose a language, and while it is being made you can still pick any other language, or the original, to stop it.'),
      msg('A translation that fails, or that you delete, no longer leaves the recipe set to a language it has no text for.'),
      msg('While you are reading a translation, the language picker now offers "Delete this translation" right there. The menu behind the three dots still lists every stored translation.'),
    ],
  },
  {
    id: '2026-11-26',
    date: '2026-11-20',
    title: msg('Deleting a translation really deletes it'),
    items: [
      msg('Deleting a translation removed the tick but not the translation: choosing the language again showed the same text as before, and no new one was made until you reloaded the app. A deleted translation is now gone, and choosing the language again makes a fresh one.'),
      msg('The language picker is tidier. The small crosses on the languages are gone; deleting a translation is rare, so it has moved into the menu behind the three dots.'),
    ],
  },
  {
    id: '2026-11-25',
    date: '2026-11-20',
    title: msg('Sending a recipe keeps it open'),
    items: [
      msg('When you send a recipe to a friend, the recipe now stays open behind the email form. Before, it closed as soon as the form appeared, so after sending or cancelling you were back in the list and had to find the recipe again.'),
    ],
  },
  {
    id: '2026-11-24',
    date: '2026-11-19',
    title: msg('Translations keep their steps'),
    items: [
      msg('A translated recipe could come back with several steps run together into one point. Each step is now translated on its own, and a translation whose number of steps does not match the recipe is thrown away and asked for again instead of being saved.'),
      msg('A translation saved before this fix stays as it is. To correct one, open the language menu on that recipe, delete the language, and choose it again.'),
    ],
  },
  {
    id: '2026-11-23',
    date: '2026-11-19',
    title: msg('Fix for a page that kept reloading'),
    items: [
      msg('On some browsers the app could reload itself over and over, flickering and impossible to use. That was a fault in an earlier fix: when a part of the app would not load, it reloaded the page to recover — and then did so again on every reload. It now reloads once at most.'),
      msg('If part of the app still cannot be loaded after that, you now get a message that says so, with a button to reload and one to reset the saved app files, instead of a blank or flickering page.'),
    ],
  },
  {
    id: '2026-11-22',
    date: '2026-11-19',
    title: msg('Paste a recipe as text'),
    items: [
      msg('Adding a recipe has a fourth way in: Text. Paste a recipe from a chat message, a note or another app — ingredients and steps in any order — and it is sorted into the form for you to check, in the language it was written in.'),
      msg('If what you pasted turns out not to be a recipe, you are told so instead of getting an invented one, and your text stays in the box.'),
    ],
  },
  {
    id: '2026-11-21',
    date: '2026-11-19',
    title: msg('Translations that come out wrong are no longer kept'),
    items: [
      msg('A translation could come back with stray text from the AI in the middle of the title, and was saved like that — so the recipe stayed broken in that language until you deleted it. Such a result is now thrown away and asked for again, and if the second try is no better you get a message instead of a damaged recipe.'),
      msg('Tags and nutrition appear sooner after you save a recipe.'),
    ],
  },
  {
    id: '2026-11-20',
    date: '2026-11-18',
    title: msg('Fixes for a blank page and for deleting translations'),
    items: [
      msg('After an update, the app could open as a blank white page on a device that still had the previous version cached — it now notices and reloads itself once.'),
      msg('A translation of the recipe’s own original language could not be deleted, which was exactly the one you would want to remove when it came out wrong.'),
    ],
  },
  {
    id: '2026-11-19',
    date: '2026-11-18',
    title: msg('Better shared links, and a fix for translation'),
    items: [
      msg('Translating a recipe from a connected account used to fail outright. It now works — the check behind it was asking whether you owned the recipe rather than whether you could see it.'),
      msg('A shared link pasted into WhatsApp, Slack or a message now shows the recipe’s name and photo instead of a bare address. Shared recipes are kept out of search engines.'),
      msg('Guests can now see all of a recipe’s photos, its nutrition, switch between any languages you had already translated it into, and flip between °C and °F.'),
      msg('Saving a shared recipe as a PDF now names the file after the recipe.'),
      msg('Recipes with a live public link are marked in your list, and there is a new "Shared" filter to see them all at once.'),
      msg('Polish is no longer offered as a translation language.'),
      msg('The language picker now ticks the languages a recipe has already been translated into — those open instantly and cost nothing — and lets you delete any of them you no longer want.'),
      msg('The options menu behind the three dots no longer runs off the side of the screen on a narrow phone, where half its labels used to be cut off.'),
      msg('Added to your home screen, the app now shows its own key symbol on the deep green of the app itself — and is called Speisekammer, not the old name it had kept there.'),
    ],
  },
  {
    id: '2026-11-18',
    date: '2026-11-18',
    title: msg('Share a recipe with someone who has no account'),
    items: [
      msg('Open a recipe, choose "Create public link", and send it to anyone — they can read the whole recipe without signing up or installing anything.'),
      msg('They can change the servings and the amounts follow, step through cook mode with its timers, and print or save it as a PDF.'),
      msg('Sharing is per recipe and off until you turn it on. "Stop sharing" takes the link down again, and anyone still holding it sees nothing.'),
      msg('Your private notes and ratings are never part of a shared link, even though they sit on the same recipe.'),
      msg('The old "Copy share link" button handed out a link that only worked for people who already had an account; it now creates a link that genuinely works for anyone.'),
      msg('Cook mode now fills the screen on a laptop or desktop again, instead of being squeezed into a narrow column.'),
      msg('A shared link now also introduces the app to whoever opens it, with a new "About" page at /about listing everything it can do — reachable from the sign-in screen too.'),
      msg('The app goes by one name everywhere now: Speisekammer, including the browser tab and the installed app on your phone.'),
      msg('Shared pages follow your device’s light or dark setting, which they previously ignored.'),
    ],
  },
  {
    id: '2026-11-17',
    date: '2026-11-17',
    title: msg('Moved to Google\'s Gemini 4 models'),
    items: [
      msg('Recipe extraction, tagging and the rest now run on Gemini 4, the generation that replaced the models this app was using.'),
      msg('The old model tier had been returning "high demand" errors; the new one is answering normally.'),
      msg('A failed AI request now explains itself instead of showing Google\'s raw error, and says when the problem is ours rather than your recipe.'),
      msg('Requests that fail because the service is briefly busy are retried automatically — previously that only worked for the quick tasks, never for recipe extraction.'),
    ],
  },
  {
    id: '2026-09-05',
    date: '2026-09-05',
    title: msg('Ratings you each own, and a faster brain'),
    items: [
      msg('You and anyone you are connected with can now rate the same recipe separately. Your stars are yours; theirs appear underneath.'),
      msg('Filtering your recipes by a connected person actually works. Picking someone used to leave every recipe on screen.'),
      msg('Each AI task can run on its own model. Put tagging and shopping lists on the cheap one and keep extraction on the capable one, in Settings.'),
      msg('Settings can be saved again. Changing your model or temperature unit had been silently failing.'),
      msg('Recipe extraction now uses Google’s current Gemini release automatically, so it keeps improving without an update.'),
      msg('AI requests retry themselves when Google is briefly overloaded, instead of showing you an error.'),
      msg('The notes field no longer calls itself “Personal”. It now says who can actually read it.'),
      msg('Installed app on a phone: new versions arrive on their own rather than needing a reinstall.'),
    ],
  },
];

export const LATEST_RELEASE_ID = RELEASES[0]?.id ?? '';

const STORAGE_KEY = 'changelog-seen';

/** The newest release id this reader has acknowledged, or null if never. */
export function readSeenReleaseId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Private mode, or storage blocked. Treating it as "seen" is the quiet
    // choice: a reader who cannot persist the acknowledgement would otherwise
    // be shown the same notes on every single load.
    return LATEST_RELEASE_ID;
  }
}

export function markReleasesSeen(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, LATEST_RELEASE_ID);
  } catch {
    // Nothing to do — see readSeenReleaseId.
  }
}

/** Releases newer than what the reader has seen. Empty when they are up to date. */
export function unreadReleases(seen: string | null = readSeenReleaseId()): ReleaseNote[] {
  if (!seen) {
    // First ever visit. Someone new to the app has no "new" to catch up on, and
    // opening with a changelog is a poor first impression.
    return [];
  }
  return RELEASES.filter((r) => r.id > seen);
}
