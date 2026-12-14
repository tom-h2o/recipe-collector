# Pictures of dishes: every recipe in everyone's style, and scenes that differ

Date: 2026-12-13. Status: design, agreed with the owner on 2026-12-13. The list of styles is settled; building waits for the owner's go (the owner asked not to build it yet).

## Why

Recipes without a photo of the dish show a painted picture (`recipes.sketch_url`, "Drawings of dishes" in CLAUDE.md). Every picture is painted in **one** style, chosen by the admin for everyone (`settings.sketch_style` on the global row; the still life after Cézanne since 2026-12-12). People differ: the owner likes the Cézanne pictures, Charlotte would like something modern.

The pictures also look **too alike**. The twelve newest, side by side on 2026-12-13, are twelve times the same picture: one dish in the centre of a wooden table, seen from slightly above at the same distance, a white or blue-checked cloth, two or three ingredients scattered beside it. The per-recipe setting (`settingFor()`: surface, cloth, background, light) hardly shows, because every option is "a table with a cloth in front of a wall". The style is only part of the sameness; the scene is the larger part.

Success, for the owner: each person sees the recipes in the style they like and can switch at once; pictures of different recipes clearly differ; each picture still says what there is to eat.

## Goals

1. Several styles, one per art epoch, plus **Surprise me** (Überrasch mich). Each person chooses their own style and sees every recipe that shows a painted picture in it.
2. A **scene** per recipe (what is shown: viewpoint, moment, place) kept apart from the **style** (how it is painted), so that recipes differ from each other.
3. A new scene on demand, with the earlier scenes kept.
4. For any one recipe, a person may choose another style for themselves.
5. **Everyone who sees a recipe can do everything with its pictures, for themselves** (the owner, 2026-12-13): a connected account looking at another person's recipe can paint a new scene, repaint a picture, choose another picture of a style or another scene. What they choose changes only what they see; what they paint is stored with the recipe, so the owner (and anyone else who sees it) can choose it later.

## Non-goals

- Painted pictures for recipes that show a real photo of the dish, unless someone asks for one ("Create a picture").
- Keeping copies of a shared recipe in step after it was accepted. Decided: copies stay separate, as their text does. A copy brings the scenes and pictures its original had when it was accepted.
- Editing prompts from a screen (prompts change in code, with tests, as today).

## Anti-goals

- **Switching style must never call an AI.** The owner does not want every recipe run through the AI each time someone changes their mind; that is why every style is painted ahead.
- A dish no longer recognisable (a risk for abstract styles and for Surprise me).
- One person's choice changing what another person sees: their style, their style for one recipe, the scene and the picture of a style they see, also on a connected account's recipe. (Only the owner's choices reach others, as the default for anyone who has not chosen.)
- Losing pictures: an earlier scene stays (the owner's rule of 2026-12-12, that drawing again keeps the old picture).
- Painter names in the release notes (the owner's standing rule about Cézanne, applied to every painter), and in prompts the names of artists whose work is still protected (Warhol, Thiebaud, anyone living or recently dead): such styles are described in words.

## Constraints

- **Cost** (image model Nano Banana 3, 3.4 US cents a picture, `shared/sketchModels.ts`). On 2026-12-13: 58 recipes, 27 showing a painted picture (20 with no photo of the dish, 7 with the drawing chosen as cover), 31 showing a photo. Painting the 27 in seven styles with new scenes is about 190 pictures, about 6.50 dollars once at full price. **Only the person's own style is painted at once; every other style goes through Gemini's Batch mode** (decided by the owner, 2026-12-13: half price, results within 24 hours; Nano Banana 3 at 1K about 1.7 cents). A new recipe without a photo then costs one picture at full price and six at half (about 14 cents) instead of one; at the last 30 days' rate (35 new recipes, roughly half without a photo) about 2.30 dollars a month instead of 60 cents. Every style is still painted for every scene, so switching style never calls an AI. The scene and Surprise texts are short text calls on top, each cheaper than a picture.
- **Storage**: a painted picture averages 694 KB; this adds roughly 130–250 MB to a bucket of 51 MB; the free tier holds 1 GB.
- **Functions**: 11 of 12 Vercel functions are used; no new file in `api/`. New actions are branches of `api/account.ts`, like `draw` today.
- **Time**: one image call runs at once, under `waitUntil` as today; the other styles are handed to a batch job, whose results are collected later (on opening the admin card and by a scheduled check that is a branch of an existing function, not a new one). A picture that fails in a batch is sent again with the next one.
- **Allowance**: painting ahead and the admin backfill take nothing from anyone's allowance (as today); a person's own tap on Create a picture, New scene or Repaint this picture takes one unit, as `draw` does today.
- `recipePicture()` (`shared/recipePicture.ts`) decides the picture everywhere a recipe shows one (card, recipe, admin, plan, picker, Suggest, public page, link preview, collection covers). It must learn whose view it draws.

## Approaches considered

1. **One style for everyone, more styles to choose from** (today's mechanism). Cheapest, but Charlotte gets no choice.
2. **Each person's style for new pictures only**, plus a choice when drawing again. Costs what today costs; a picture belongs to the recipe, so a style change shows only on pictures made afterwards, and a recipe received from someone else shows their style.
3. **Every style painted ahead** (chosen). Each person sees every recipe in their own style at once, with no AI call when switching. About 6.50 dollars once (half through Batch mode) and a few dollars a month; more to build.

The owner chose 3, because the cost is small and paid once. A shared pool of pictures across copies of a shared recipe was considered and dropped: a copy already brings every style, and only six recipes had been shared.

## How it behaves (decided with the owner)

**Styles** (settled by the owner on 2026-12-13, after trying the prompts in Gemini): Baroque (after Heda's breakfast still lifes), Impressionism (after Manet's still lifes), Post-Impressionism (the existing Cézanne style), Cubism (after Juan Gris), **Pop Art**, **Modern** and Surprise me: seven. **Pop Art and Modern each mix variants**, one picked at random per scene (from the scene's id, like `settingFor()` today, so the same scene keeps its variant and New scene may bring another) and stored with the picture: Pop Art is thick paint laid on like frosting, a screen print in loud colours, or the dish as an oversized soft sculpture in a gallery (1960s Pop Art too); Modern is geometric abstraction (the banana bread was still recognisable in the trial) or a contemporary food-magazine illustration. The owner liked every Pop Art variant and the modern ones; mixing gives the style variety of its own. None names an artist. **The black marker goes** (the owner, 2026-12-13: it does not look good); marker drawings made before stay as earlier scenes, and the even-paper step (`api/_lib/evenPaper.ts`) has nothing left to do for new pictures. In the app a style is named by its epoch, never by a painter.

**Your style.** Settings → General → "Style of your pictures": a choice of the styles. Until a person chooses, the admin's style is theirs (Admin → System keeps its choice, now as the default). Switching changes every painted picture that person sees, at once.

**The gallery.** One tile shows the current scene as a collage of its styles, never one tile per style. Tapping it opens the overview: the scene in every style, the person's own marked, the scene's short title underneath ("Fresh from the oven on the windowsill"), and:

```
Banana bread in every style
[Baroque] [Impressionism] [Post-Imp. ✓]
[Cubism]  [Pop Art]       [Modern] [Surprise me]
Scene: Fresh from the oven on the windowsill

   [ Use for this recipe ]      ← this style, for me only
   Back to my style
   [ New scene ]
   Repaint only this picture    ← small
Other scenes  ▸
```

**For this recipe.** Choosing a style here applies to this recipe and to this person only. **It must be plain that a recipe differs from one's own style** (the owner, 2026-12-13), in three places:

- **In the recipe**, a small label on the picture: "Baroque · this recipe only". Tapping it opens the overview.
- **In the overview**, under the styles: "Differs from your style (Post-Impressionism)" with **Back to my style**.
- **In Settings**, under "Style of your pictures": "3 recipes show another style" with **Show** (the recipe list filtered to them) and **Use my style everywhere**.

Recipe cards in the list carry no sign of it: a card has no room to spare, and the label in the recipe and the count in Settings say it. (My call.)

**Create a picture** (a recipe that shows a photo; anyone who sees it): paints the scene in the person's own style at once and hands the other styles to a batch (within 24 hours); the gallery shows the existing "Creating the picture…" tile until the first is ready. The photo stays what a person sees until they choose the collage instead (for the owner, as the cover, which is what everyone without a choice of their own sees; for anyone else, for themselves).

**New scene** (anyone who sees the recipe): a new scene is written, with a different direction from the last, and painted in the style of the person who asked at once, the other styles through a batch (about 14 cents). From then on that person sees the new scene; the scene they saw before moves to "Other scenes" and can be chosen again. "Other scenes" lists every scene of the recipe but the one the person sees, newest first, each made by someone else named ("by Charlotte"). **Repaint only this picture**: the same scene in the one style looked at, for a failed picture (text in it, the wrong dish), 3.4 cents. On Pop Art and Modern it asks which variant: "Repaint as: Frosting · Screen print · Sculpture" (Modern: Abstract · Illustration), so a variant can be chosen on purpose; the variant shown is named under the picture ("Pop Art · Screen print"). There is no setting for variants ("always screen print"): mixing at random is the point. On Surprise me, New scene also brings a new idea.

**Every picture is kept** (the owner, 2026-12-13: each was paid for). A scene can therefore hold **several pictures of one style**: the first, every repaint, every variant painted on purpose. In the overview a style with more than one carries a small count on its tile; tapping it shows that style's pictures in this scene as a row, the one the person sees marked, and they can see another instead (**Show this one**). Repainting never removes the previous picture; the new one becomes the one shown to the person who repainted it.

```
Pop Art · 3 pictures in this scene
[Screen print ✓] [Frosting] [Sculpture]
   [ Show this one ]
   Repaint as: (Frosting) (Screen print) (Sculpture)
```

**The scene's title** is shown under the collage, under the full view of a picture and in the list of other scenes. The full scene text is long, English and written for the image model, so only Admin shows it (with the prompt, as Admin → Recipes does today).

**Whose choice counts.** Every choice about a recipe's pictures is a person's own: their style for it, the scene, which picture of a style, whether they see the painting or the photo. **Until a person chooses, they see what the owner chose**, and an owner who has not chosen either sees the scene made last by the owner or the admin backfill and, of each style, the first picture painted in that scene. So a connected account follows the owner's changes until it makes a choice of its own, and a scene or picture someone else painted never becomes the owner's by itself: the owner finds it under "Other scenes" or in a style's row and can choose it. The public link and the link preview show the owner's view.

**Shared recipes.** Sending a recipe or a collection makes copies, as today; a copy takes the original's scenes and pictures as they are when accepted and then goes its own way, with its recipient as owner. Connected accounts (`account_links`; none in production yet) look into another person's recipe itself, without a copy, and can do everything above, for themselves (goal 5).

**Surprise me** is a style like the others: chosen as one's own style, it shows every recipe as its own invented picture. (My call; the owner did not object.)

## My calls (the builder may revisit them)

- **The scene is written by a call of its own** (task `scene`, model chosen by the admin like every task, in Admin → Prompts), not inside the tagging call as first floated: New scene needs it without tagging again. Input: title, `dish_look`, `sketch_ingredients`, and a **direction** the app picks at random from lists (viewpoint × moment × place, e.g. "from directly above", "just cut, a knife beside it", "on a windowsill"), because a language model left alone favours the same few. Output: `scene` (two to four English sentences: what is seen, from where, where, what lies beside it) and a short title in English and German. The scene must fit the dish (chili in a pot on a stove, not on a picnic blanket) and keep it recognisable.
- **A style says only how a picture is painted.** The setting lists of the painted styles go; the scene replaces them. A variant on a flat or empty ground (the screen print, the abstraction, the illustration, the gallery) keeps the scene's viewpoint and moment and leave out the place.
- **Surprise me** gets its own call (the model the admin chooses for it, Opus to start with), which invents scene **and** look in one, also given a random direction; its text is stored with its picture.
- **Choices fall back to the owner's** (see "Whose choice counts"): one rule for scene, picture of a style and painting-or-photo, so a connected account that never chooses sees what the owner sees, in its own style. (My call, from the owner's goal 5.)
- **A tap by someone who does not own the recipe costs their own allowance** (one unit, as for the owner), never the owner's.
- **The public page and the link preview** show what the recipe's owner sees (their style, their choice for this recipe).
- **Existing pictures**: the 27 recipes that show a painted picture (only these, decided by the owner, 2026-12-13; the 31 with a photo as cover get scenes only when someone taps Create a picture) get a new scene in every style from the admin backfill. **Every** drawing a recipe has today (each `recipe_images` row with `source = 'sketch'`, not only `sketch_url`: drawing again and restyling kept the old ones) becomes an earlier scene of its own, kind `legacy`, with its one picture; it leaves the gallery, where the collage now stands. Nothing is lost. **The 7 recipes where someone chose a drawing as the cover over their photos** (each has one to three photos; Margret's Marmorkuchen, Shakshuka, Dan Dan Nudeln twice, and others, on 2026-12-13) get the new scene as their cover, so everyone sees it in their own style; the drawing that was the cover becomes an earlier scene (decided by the owner, 2026-12-13). The admin's "Paint again in this style" (restyle) goes, since every style exists.
- **Choosing a legacy scene again** (anyone who sees the recipe): it is painted in the missing styles first, like New scene (the chooser's style at once, the rest through a batch; one unit of the chooser's allowance), from the stored `dish_look` and ingredients plus the old setting as its scene text. Until it is complete the person keeps seeing their current scene.
- **When a person's style has no picture for the scene shown** (still being painted, failed or refused, or a style added later): the scene in the admin's default style, else in the owner's style, else any style the scene has; a scene with no picture at all is not shown (the recipe keeps the previous scene or the photo). Switching style never fills a gap.
- **A new scene becomes the shown one as soon as its first picture is stored** (the owner's own style, painted first); the other styles follow from the batch, within 24 hours, and until then the rule above applies.
- **A style added later** is painted, by the admin backfill, only for the scenes someone currently sees (the owner's, and any a connected account has chosen); other scenes keep the styles they have.
- **Deleting stays with the owner** (in the overview), because it takes a picture from everyone: a scene can be deleted as a whole, and a single picture on its own (a failed one with text in it, say), but **only what nobody sees**: not the owner's own scene or pictures, and not what a connected account has chosen (the overview says "Someone else shows this"), so no gap opens for anyone. A mistaken Create a picture on a recipe with a photo is undone this way, as long as nobody has chosen to see it. Nothing is ever deleted except by the owner's tap. Files go through the server with the same "still used elsewhere" check as deleting a recipe, since copies made by sharing point at the same files. (My call: the owner asked that everyone may do everything for themselves; deleting cannot be for oneself only.)
- **When a connection ends** a person's choices for the other's recipes go with it; the scenes and pictures they painted stay with the recipe. When an account is deleted its choices go and its scenes keep their pictures (`created_by` cleared).

## Suggested data shape (the builder may refine it)

- `recipe_scenes`: id, recipe_id, scene text, title_en, title_de, direction, kind (`scene`, or `legacy` for a drawing made before), created_at, created_by.
- `scene_pictures`: id, scene_id, style, variant (for Pop Art and Modern), url, prompt as sent, created_at, created_by; any number per scene and style.
- `recipe_picture_choices`: user_id, recipe_id, scene_id (null: as the owner), style (null: one's own style), painting_over_photo (null: as the owner). The owner's row is the default for everyone else; the cover stays `recipes.image_url` for the owner.
- `scene_picture_choices`: user_id, scene_id, style, picture_id (none: as the owner, else the first painted).
- The person's own style: `settings.sketch_style` on their own row (the column exists since 0092 and RLS lets a person update their row).
- Scenes and pictures are written by the server only (service key), after `userCanReadRecipe()`, which widens to connected accounts; `draw` today is owner only and must widen the same way. The choice tables are a person's own rows, readable and writable only for recipes they can read.
- Everything that today knows about a recipe's files must know these: `filesOfRecipe()` / `filesStillUsed()` (deleting a recipe), `photosOnlyTheyUse()` (deleting an account), `copyOfRecipe()` and the collection copy (sharing), `recipePicture()`. RLS and pgTAP cases for every new table; `EXPECTED_SCHEMA` raised.

## Style texts

The list is settled (above). The style texts start from the trial prompts in `2026-12-13-picture-styles-trial-prompts.md` beside this file and are tuned on the first real pictures in the app; the plan does not include a separate trial.

## Left to the builder

The final prompt texts (from the trial versions), the direction lists, the overview's details, the batch job (submitting, collecting, retrying), the migration, the admin backfill card, tests.

## Rollout

1. Trial pictures: done by the owner in Gemini on 2026-12-13 (banana bread); the list of styles follows from it.
2. Build.
3. Admin → System backfill: scenes and every style for the recipes that show a painted picture, **through Gemini's Batch mode** (decided by the owner, 2026-12-13): half price (Nano Banana 3 at 1K about 1.7 instead of 3.4 cents), results within 24 hours, so about 3.20 dollars instead of 6.50. The admin starts it; the results are collected later (on opening the card, and by a scheduled check that is a branch of an existing function, not a new one); a picture that fails in the batch is left for the next run.
4. A release note naming epochs, never painters; nothing in What's new about the admin's parts.
