# Sent recipes keep their photos (design, short)

Approved by the owner on 2026-12-14 ("Ja, mach das"), and widened the same day ("Ich dachte wir schicken zukünftig einfach alle Bilder mit ...").

## Why

A recipe someone sends arrives with its cover and its paintings, but not the other photos of its gallery: the cookbook page or handwritten card it was read from, photos of steps. The Franzbrötchen sent to Charlotte has five photos; one would arrive. The public link already shows the whole gallery, so a person a recipe is sent to on purpose should see no less.

Before photos can travel, a fault has to go: deleting a photo from the gallery removes its file from storage at once (`useRecipeImages.deleteImage`), without asking whether anything else still shows it. A copy names the same file, so the sender deleting a photo breaks it in every copy. On 2026-12-14 one copy in production already had such a cover.

A cover is not always one of the recipe's photos. A recipe read from a page by the Safari Shortcut, or a copy of a sent recipe, can show a cover that no gallery row names: 5 of 60 covers in production on 2026-12-14. Such a cover cannot be chosen again once the recipe shows a painting, since choosing a cover happens in the gallery. And a gallery copied to someone else would lack it.

## Goals

- Deleting a gallery photo goes through the server, which removes the file only when nothing else names it (`filesStillUsed()`, the check deleting a recipe already uses).
- **Every cover is a gallery row.** Whatever sets a recipe's cover also makes sure a row of that recipe names it: the add/edit form, the cover picture search after saving (`/api/find-image`), the Safari Shortcut's page and link import, an accepted share and "Save to my recipes". One migration adds the row for covers that have none today.
- Accepting a share, a recipe or a collection, copies the original's gallery rows onto the copy: the same files, the new owner as `user_id`, `source` and `sort_order` kept.
- Saving a connected account's recipe to one's own ("Save to my recipes", `adoptRecipe`) takes its gallery too (my call: the same "a copy of someone's recipe" as a share, and the delete fix covers it).

## Non-goals

- Copies already accepted get nothing afterwards, beyond their own cover becoming a row: a copy is the recipe as it was when accepted.
- No file is duplicated in storage.
- A copy does not stay in step with the original.

## Approaches

1. **Rows naming the same files** (chosen): cheap, no storage cost, how paintings already travel (`copyPictures`). Needs the delete fix, which is wanted anyway.
2. Copy each file in storage: every copy independent, but doubles storage and makes accept slow (five downloads and uploads), for a fault the delete fix removes anyway.

For the covers: (a) a row wherever a cover is set, plus a one-time backfill (chosen: the gallery then holds everything the recipe has shown, as 0046 intended); (b) a special cover tile in the gallery for a cover no row names (dropped from PR 2 at the owner's word: it would be a second kind of photo).

## Rules

- The server deletes a gallery row only for the row's owner (`recipe_images.user_id`, as the delete policy), then removes the file if no row, cover, drawing, scene picture, pending share or cached reading names it. A photo that is the recipe's own cover keeps its file (the cover names it); what the app shows as the cover afterwards is unchanged from today.
- An external picture (no `storage_path`, not in our bucket) is copied as a row and deleting it deletes only the row.
- A cover is added to the gallery only when no row of that recipe names the same address: saving a recipe again, or running the backfill again, adds nothing. Its source is `upload` for a file in our bucket, `stock` for the picture search, `website` otherwise.
- Copying the gallery never fails an accept: a failure is logged and the copy keeps its cover and paintings.
- A collection share copies the gallery only for the recipes it copies, never for those the recipient already had (`alreadyHad`).
