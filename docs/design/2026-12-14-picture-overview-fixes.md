# Pictures of dishes: the owner's list of defects (2026-12-14)

The owner went through the picture overview after the first day of use and
listed nine defects. Each was settled in a question-and-answer round; this
records the outcome. It is built in two PRs: first the admin card (below,
"Admin card"), then everything else.

Facts found while answering, for the record: no account in production is
connected to another (`account_links` was empty), so "for everyone" in the
delete question was fixed wording, not a fault. Switching to an earlier scene
painted the person's style there and then (about 18 s each, three of the
owner's five paintings that day). The gallery marked `image_url` as the cover
whatever the recipe really showed. All 22 Batch pictures of the day had
arrived within hours; none waited overnight.

## The overview, called "Gemälde"

- The tile in the recipe's photos and the overview are called **Gemälde** /
  **Paintings**. The overview's title is "Gemälde" with the recipe's title
  small underneath (it was "<title> in every style"). The tile shows only the
  pictures, no scene title.
- Top to bottom:
  1. the large picture;
  2. one line saying where its style comes from: "Your style from Settings:
     Baroque" or "For this recipe only: Cubism · **Back to my style**";
  3. the styles as one row of small pictures that scrolls sideways, so the
     large picture stays on screen (the three-column grid pushed it off a
     phone when the last style was tapped);
  4. for Pop Art and Modern, a row of the epoch's variants; for Creative, the
     ideas painted so far;
  5. **This picture**: **Use as cover** (also sets the style for this recipe
     when it is not the person's own, with a small line under the button:
     "This recipe then shows Cubism instead of your style."), or "This is the
     cover ✓" when it is; **Back to my style** while a recipe-only style is set;
  6. **Scenes**: the current scene's title, **New scene**, the other scenes.
- Buttons are at least 44 px high and full rows on a phone, not small chips.

## Styles still on their way (Batch mode)

- A style queued for Batch mode shows "Arrives by tomorrow" on its tile, with
  no spinner. The large view says so in a sentence and offers **Paint now**,
  which paints at once and counts as one of the day's 20 paintings.
- **Paint now** is also offered for a style never queued or failed (it was
  "Paint in this style").
- The Batch picture of a style painted with **Paint now** is discarded when it
  arrives (Gemini cannot withdraw one request of a batch; it is paid anyway).

## Repainting

- **Repaint is removed** for Baroque, Impressionism, Post-Impressionism and
  Cubism: a second picture of the same scene and style looks nearly the same,
  and New scene is the way to something different. No scene has two pictures
  of one style in production, so nothing needs tidying.
- Pop Art (Frosting, Screen print, Sculpture) and Modern (Abstract,
  Illustration): the variants row shows the variants painted as pictures (a
  tap shows and chooses one) and the missing ones as dashed tiles, "Paint as
  Frosting", painted at once on request (one of the 20). Variants are not
  painted ahead in Batch mode.
- **"Surprise me" is renamed "Creative" / "Kreativ"** everywhere, Settings
  included (the id stays `surprise`). Its button is **New idea** / **Neue
  Idee**: each idea is a new picture text, so a second picture really differs.
  Earlier ideas stay in its row.
- The earlier question about full-text "Repaint as Abstract" buttons is
  superseded by these two points.

## New scene, switching scenes

- **New scene** still paints the person's style at once (about 20 s). While it
  paints, the large picture becomes a dashed area "Painting a new scene…"; the
  old picture comes back if it fails.
- **Switching scenes** shows the scene at once, with a small spinner on the
  tapped row while the choice is saved, and a second tap visibly blocked. It
  never paints. If the person's style is missing, the scene shows a picture it
  has, labelled with its style.
- A scene of today's kind that lacks styles still orders them in Batch mode
  when chosen.
- **Earlier scenes** ("Earlier picture", made from drawings before 2026-12-13)
  are for looking only: choosing one orders nothing and paints nothing, and
  there is no Paint now; a line points to **New scene** for every style. The
  owner wants to start from new scenes; the earlier ones look too alike.

## Deleting

- Deleting a scene asks nothing. The row becomes "Scene deleted · **Undo**"
  inside the overview (a notification would sit behind the sheet) for 5 s,
  then it is deleted. If connected people see the recipe the line names them:
  "Scene deleted, also for Anna". Closing the overview within the 5 s deletes
  at once, as in the meal planner.
- The same for one picture (a variant or a Creative idea). Deleting stays the
  owner's.

## The cover

- The gallery's "Cover" badge marks what the recipe really shows at the top:
  the paintings tile when the painting is shown, else the photo.
- **Use as cover** on a photo (photo viewer) also switches from the painting to
  that photo. "Show the photo" / "Show the painting instead of the photo"
  leave the overview.
- **Everyone chooses their own cover**, a photo or the painting. Rule: whoever
  shows the owner's cover, whether they never chose or chose that very photo,
  follows the owner when the owner changes it. Whoever chose another photo or
  the painting keeps it. If the owner deletes the photo someone chose, they
  fall back to the owner's cover. This needs a per-person photo in
  `recipe_picture_choices` (a migration).

## Seeing the style

- The painting in the recipe always carries its style, with the variant for
  Pop Art and Modern ("Pop Art · Screen print"), and "· for this recipe only"
  when it is not the person's own. A tap opens the overview. Only in the
  recipe, not on the cards in the list.
- Settings, under the style chips, always says: "Applies to all recipes except
  those you chose a style for yourself." The line counting recipes in another
  style, with Show and Use my style everywhere, stays.
- Asked for after the round (2026-12-14): Settings is a small art lexicon.
  The styles become a list of rows, each with its name, the epoch, two
  sentences on what the pictures look like (and whose still lifes they
  follow) and the best-known painters. Painter names are wanted here; the
  release note still names none.
- Asked for after the round (2026-12-14): **Random** / **Zufällig** in Settings.
  Every recipe without a style of its own shows a style picked at random
  (Creative included); **Shuffle again** deals them out anew. Recipes with a
  style chosen for them keep it.

## Admin card (PR 1)

Admin → System → Pictures of dishes shows four numbers about Batch mode:
**Ordered** (pictures waiting now), **Arrived** (last 7 days), **Failed**, and
**Average time until Gemini finished** (last 7 days). Gemini's finish time is
stored when a batch is collected (`picture_jobs.finished_at`, migration 0094;
the batch's `endTime`, else its `updateTime`); the 22 pictures before it have
none, so the average starts empty. No release note (admin only).

## Data

- At the end of PR 2's rollout: delete the 7 earlier scenes whose only picture
  is a marker drawing (nobody sees any of them; no cover, gallery row or other
  picture names their files), then the 7 files, with the service key fetched
  only after the owner's explicit approval at that moment. The other earlier
  scenes stay.

## Own calls (checked by the owner)

- PR 2 gets a release note, naming no painter; PR 1 none.
