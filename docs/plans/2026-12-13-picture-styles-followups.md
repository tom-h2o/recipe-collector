# Picture styles: decisions taken and follow-ups

What was decided while building `docs/plans/2026-12-13-picture-styles.md` (spec `docs/design/2026-12-13-picture-styles.md`) where the plan or spec left a question open, and what was knowingly left for later. Each decision names what it costs if it was the wrong call.

## Rollout, in order

1. Merge; the migration job applies 0093. Admin → System shows schema 0093.
2. Set `CRON_SECRET` in Vercel (Production) and redeploy. The System tab's configuration lists it.
3. Once the new build is live, run `select public.scenes_from_drawings();` once more in the SQL editor: a drawing the old server made between the migration and the deploy is otherwise left as a gallery row with no scene.
4. Check the daily schedule (`collect-pictures`, 03:17 UTC) reaches the handler: its execution history, or `vercel schedules invoke collect-pictures`, shows 200, not 401.
5. Admin → System → Pictures of dishes → **Paint scenes in every style (batch)**, then **Collect finished pictures** the next day (or let the schedule do it). Estimated about 3.20 $ for the recipes in production on 2026-12-13.

## Decisions taken during the build

- **Legacy file names**: `styleOfFile()` reads the style only from the segment before `-<8 hex>.<ext>` and only if it is a known style; anything else is `marker`. Cost if wrong: one earlier picture labelled marker.
- **Task order**: the two new AI tasks (`scene`, `surprise`) were added with their prompts (Task 4), not with the migration (Task 2), whose own test would have failed. Cost: none.
- **Server answers with `picture_view(recipe, caller)`**, not `my_picture_view` (which needs `auth.uid()`, null with the service key). Cost: none.
- **`queueStyles` stub**: Task 5 shipped a stub that queued nothing; Task 6 replaced its body. Cost: none.
- **First scene only when the recipe has none, an earlier drawing included.** Regenerate tags never repaints. Cost: a recipe with only an earlier drawing waits for the backfill or a person's New scene.
- **Style prompts**: light *quality* stays as technique, light *direction* goes to the scene; Cubism's wood grain stays (technique). Cost: one reword.
- **`recipe_scenes.created_by` has no foreign key**, so deleting a connected account never turns its scene into the owner's (and so everyone's). Cost: a dangling id in a column nothing joins on.
- **Reasoning**: `scene` runs with reasoning lowered (short text from a given direction while someone waits); `surprise` keeps it on (the imaginative one, on Opus). Cost: one line in `supabase.ts`.
- **Task list test** reads 0086's list plus the keys later migrations add to row 1. Cost: a test refactor.
- **Batch log rows carry no person** (`sketch-batch`, user null); the job row keeps who asked. A schedule-written row must not count as someone's call, activity or last-seen. Cost: Admin → Usage per person does not show batch pictures (the tap that started them is logged).
- **New scene / another scene paints the wanted style at once** when the scene lacks it, even if a batch job for it waits, and the choice is set only once the picture exists; a failed paint is 502 and changes nothing. Cost: a paid duplicate if the batch picture arrives later (kept as a second picture).
- **Queue only styles with no picture and no waiting job.** Cost: none.
- **Delete refusals**: "This is what you see. Choose another one first." when it is the owner's own view, else "Someone else shows this." when anyone shows it.
- **An explicit "show the photo" wins** over the cover check (`painting_over_photo = false` shows the photo even if the cover is a handwritten card); the public link agrees. Cost: such a recipe shows the card instead of the painting.
- **"by <name>"** comes from the viewer's own account links; a creator not among them (the viewer, a deleted account, an ended link) shows no line. Cost: none in practice.
- **The overview marks the style the person wants for this recipe**, which equals the one seen except while that style is still being painted. Cost: one tile's ring.
- **Recipes shown in another style are kept in the store** (recomputed on sign-in, after a style save and after the overview writes a style), not only while Settings is open. Cost: one small query on those events.
- **The admin default offers six styles, not Surprise me** (it would cost an extra AI call per picture for everyone who never chose). Cost: one chip.
- **The backfill also repairs scenes whose batch failed**: retriable failed jobs are resent, exhausted ones get a fresh job, never both, and a run stops after a step whose batches were all refused. Cost: an early stop the admin can restart.
- **Final review fix wave**: New scene no longer alternates between two directions; prompts allow what lies beside the dish; marker is not offered per recipe; a failed first painting removes its file; collection stops starting work after 200 s; the backfill leaves a scene still being created alone; `CRON_SECRET` is in the configuration report; a used-up allowance is said after the recipe was closed.

## Known gaps, for the owner

- **No per-person spending ceiling.** Every painting takes one unit of the 100-a-day allowance, and one unit buys about 14 cents of image output, so one person can spend about 14 $ a day. Whether to cap paintings separately is the owner's call.
- **The backfill also paints scenes nobody sees** (every style of every scene). Revisit before an eighth style is added: it multiplies the backfill.
- **Suggest shows the owner's painting**, not the viewer's (it reads with the service key).
- **`picture_view` runs twice per row** (`painting` and `painting_over_photo` each call it). Measure before a large list selects both.

## Smaller follow-ups

### Server and batch

- Two concurrent `queueStyles` can send the same failed jobs twice (paid twice; collection does not store duplicates).
- A partial update after a successful batch create marks all its jobs failed while Google still runs the batch (paid twice on retry).
- The 72-hour "unreadable" cut-off counts from `requested_at`, not the send time.
- A job is claimed (`done`) before its picture is stored; a process that dies in between leaves it done without a picture. A claim error is reported like a read fault.
- `storePicture` uploads before reading the earlier picture; if that read fails the file is left behind.
- A recipe is still a backfill candidate while `writeScene` runs, so a second scene is possible.
- Waiting jobs past the collection budget rely on Batch mode keeping results.
- A step that is refused resends earlier refused jobs with each batch, so the first scene can use up its tries in one press; a style the model always refuses is queued again every run.
- `queueScene` can report another job's stale error; `queueStyles` should report per style.
- The failed count counts every failed row forever (as the plan said).
- The drop update in `pictureBatch.ts` lacks `.eq('status', 'failed')`; a database fault before a batch is reported as "Batch mode refused".
- The FAILED/CANCELLED/EXPIRED branch logs the model with its `models/` prefix.
- `getGeminiClient(resolveApiKey(…))` three times; `IMAGE_CONFIG` spread twice; a value cycle between `painting.ts` and `pictureBatch.ts`.
- `paintNow` logs under the caller, so `firstScene`'s painting row has no person while its scene and cover-check rows carry the owner.
- Deleting checks "in use" and deletes in two statements (a small race with a connected account choosing).
- Collecting a batch for a person does not re-check that they can still read the recipe (their `choose_for` is not cleared on disconnect).
- `pictureCopies` does not chunk `.in('scene_id', …)`; a collection accept copies pictures one recipe at a time; its rollback ignores its own error; a stale comment and an unused parameter.
- `withoutPaintingFields` splits on every comma (breaks on embedded selects); `missingPaintingFields` keys on the message alone.
- `collectionShare.ts` has its own retry with the column list twice, untested.
- `fail()` in `pictureAdmin.ts` maps any error naming the tables to "needs the latest migration"; a failed scene read shows "No scenes yet."; `messageOf` exists twice.
- A `limit` of 10 in the backfill may approach the function time limit when several Surprise me texts are written in series.

### Database

- `picture_jobs` is readable in full by readers of the recipe (its error may hold provider text); a column grant would be tighter.
- When a scene's wanted style is missing, the gap rule takes the oldest picture whoever painted it.
- `get_shared_recipe` falls back to `sketch_url`; with "painting" chosen and no picture it could show an old drawing (believed unreachable after `scenes_from_drawings()`).
- pgTAP gaps: a chosen scene without a picture, marker → null, one person reading another's choices, the middle step of the own-style rule, an exact first-run count (`= 3`), a rerun picking up a newer `sketch_url`; the SQL style match is lower-case hex only.
- Two inexact comments in 0093.

### Browser

- An error from the overview outlives the sheet; reopening can show an old 409.
- No busy state for delete and choose; a confirmation closes on failure.
- The collage's title is beside the tiles; the spec says under them.
- One redundant reload per finished action; the in-flight map is keyed by recipe id only (not by account); a failure of an action started in the overview after it closed is dropped.
- The own style falls back to the default while settings load, so the other-style ids are briefly computed against the wrong style on sign-in.
- `SOURCE_LABEL.sketch` and the `sketch` gallery source remain, unused.
- Several Copy prompt buttons share one accessible name; Admin → Prompts recognises the image model by the `picture-` prefix; the counts can race after a quiet collect.
- `useStyleHere(style: string)` is looser than `PictureStyleId`; the style clamp (`isPictureStyle(x) && x !== 'surprise'`) is repeated in several places.

### Prompts and wording

- Admin → Prompts shows one variant of Pop and Modern without saying it varies per scene.
- The sculpture variant keeps "Seen at eye level from a little distance" (a viewpoint); Illustration's "long shadows" implies a light angle.
- No test that the Surprise me prompt says "no named artist" and "no text, letters or numbers".
- CLAUDE.md says "six chips"; "every style but Surprise me" would age better.

### Tests

- Several pieces were tested after the code rather than first (Tasks 5 and 7).
- Untested: `storePicture` removing its file after a failed insert, `queueStyles` throwing, painting without a chooser, `useMineEverywhere` when fewer rows come back, `scenesOfRecipe` grouping.
- The fake `rpc` in the painting tests ignores its name and arguments.
- `mockPictures.ts` picks a recipe by position and its settings mock ignores `ownStyle`; some test names and comments are stale; one e2e checks rows rather than visible labels.
- `everyTaskModel.test` is still titled "0086" and checks keys, not 0093's model values.
