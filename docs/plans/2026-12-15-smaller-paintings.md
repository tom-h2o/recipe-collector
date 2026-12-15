# Smaller Paintings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Paintings are stored about four times smaller: new ones are re-encoded before storing, existing ones are shrunk once from the admin card.

**Architecture:** One never-throwing `shrinkPicture()` (sharp, JPEG q85 mozjpeg) in `api/_lib/shrinkPicture.ts`, called by `storePicture()` (the one place both painting paths store a file) and by `shrinkStoredStep()` in `api/_lib/pictureAdmin.ts`, which the admin card drives through `POST /api/account?action=shrink-pictures`.

**Tech Stack:** Vercel functions (TypeScript, Node), `sharp` 0.34.5, Supabase storage (service key), React 19, Vitest, Playwright.

**Spec:** `docs/design/2026-12-15-smaller-paintings.md`

## Global Constraints

- Branch `claude/smaller-paintings-1797293331`, made from the gallery branch head (84f9a06); the PR goes against master after the gallery PR merges (merge master in; never rebase).
- No new `api/*.ts` file (11 of 12 used); no migration.
- `sharp` pinned exactly: `"sharp": "0.34.5"` in `dependencies`.
- Re-encoding: `sharp(bytes).jpeg({ quality: 85, mozjpeg: true })`, no resize, output `image/jpeg`. Never throws; returns the input when re-encoding fails or the output is not smaller.
- One-time shrink: replace a file only when the result is at least 20 % smaller (`SHRINK_MIN_SAVING = 0.2`); only paths ending `.jpg`/`.jpeg`; each distinct `storage_path` once; overwrite in place (`upload(path, bytes, { contentType: 'image/jpeg', upsert: true })`).
- Every user-visible English text has German in `src/i18n/de/*.ts`, "du", never "Sie".
- Release note (user-facing): title "Paintings load faster" → "Gemälde laden schneller"; one item "Paintings are now stored about four times smaller, so recipes with a painting open faster on your phone." → "Gemälde werden jetzt etwa viermal kleiner gespeichert, so öffnen sich Rezepte mit Gemälde auf dem Handy schneller." No painter names. No entry for the admin button.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01VZVEARXsuM4KZKSVh9AhBm`. No model ids in the repo.

## Review Focus

1. **A picture sharp cannot read** (corrupt bytes, an unexpected type): the original is stored; the painting is never lost. (Task 1.)
2. **A painting arrives as PNG**: stored as JPEG with a `.jpg` path. (Task 1.)
3. **The shrink run twice**: the second run replaces nothing. (Task 2.)
4. **A file several scene pictures name** (copies of a shared recipe): downloaded and replaced once. (Task 2.)
5. **A download or upload that fails mid-run**: that file is reported and skipped; the run continues and the file is untouched. (Task 2.)

---

### Task 1: New paintings are stored small

**Files:**
- Create: `api/_lib/shrinkPicture.ts`, `api/_lib/shrinkPicture.test.ts`
- Modify: `package.json` / `package-lock.json` (sharp), `api/_lib/painting.ts` (`storePicture`), `api/_lib/painting.test.ts`

**Interfaces:**
- Produces: `shrinkPicture(picture: { bytes: Uint8Array; mimeType: string }): Promise<{ bytes: Uint8Array; mimeType: string }>` — never throws.

- [ ] **Step 1: Failing tests** in `shrinkPicture.test.ts` (fixtures made with sharp in the test: a noisy 1152×864 JPEG at quality 100, the same as PNG): a large JPEG comes back `image/jpeg`, smaller, same width and height (`sharp(out).metadata()`); a PNG comes back `image/jpeg`; bytes that are not a picture come back unchanged with their type; an already small JPEG (quality 40) comes back unchanged. In `painting.test.ts`: `storePicture` uploads the shrunk bytes as `image/jpeg` to a path ending `.jpg`, also when the picture came as PNG.
- [ ] **Step 2: Run** `npx vitest run api/_lib/shrinkPicture.test.ts api/_lib/painting.test.ts` → FAIL.
- [ ] **Step 3: Implement** `shrinkPicture` and call it at the top of `storePicture` (the path's extension and the upload's `contentType` come from the shrunk picture). Add `sharp` 0.34.5. A failure inside `shrinkPicture` is `console.warn`ed, not captured.
- [ ] **Step 4: Run** the two files, `npm run lint`, `npm run build`, `npm run test` → PASS.
- [ ] **Step 5: Commit** `Paintings: stored as smaller JPEGs`.

### Task 2: Shrink the stored paintings once, from the admin card

**Files:**
- Modify: `api/_lib/pictureAdmin.ts` (`shrinkStoredStep`), `api/account.ts` (route), `src/hooks/usePictureBackfill.ts`, `src/components/SketchBackfill.tsx`, `src/i18n/de/admin.ts`, `src/lib/changelog.ts`, `CLAUDE.md`
- Test: `api/accountShrinkPictures.test.ts` (new), `tests/e2e/sketches.spec.ts`

**Interfaces:**
- Consumes: `shrinkPicture` (Task 1).
- Produces: `shrinkStoredStep(supabase: SupabaseClient, input: { after: string | null; limit: number }): Promise<{ checked: number; shrunk: number; savedBytes: number; failed: string[]; next: string | null }>` — reads distinct `scene_pictures.storage_path` values ending `.jpg`/`.jpeg`, ordered by path, greater than `after`, `limit` of them; downloads each, shrinks it, replaces it in place when at least 20 % smaller; a failed download or upload goes into `failed` (the path) and the file is left as it was; `next` is the last path checked, or null when none were left. Route `POST /api/account?action=shrink-pictures` with `{ after?: string | null }` (strict): admin only (403 otherwise), `limit` 5, answers the step's result.

- [ ] **Step 1: Failing tests**: in `accountShrinkPictures.test.ts`: 403 for a non-admin; a large JPEG is replaced in place with `upsert: true` and counted; a file already small is checked but not replaced; a PNG path is never read; two rows naming one path → one download, one upload; a failed download lands in `failed` and the next file is still done; `next` is null when nothing is left; a second run over the same (now small) files replaces nothing. In `sketches.spec.ts`: the card's **Shrink stored pictures** button posts until `next` is null and then says how many pictures were shrunk and how much was saved (e.g. "12 pictures shrunk, 8.1 MB saved").
- [ ] **Step 2: Run** `npx vitest run api/accountShrinkPictures.test.ts` and `npx playwright test tests/e2e/sketches.spec.ts --trace off` → FAIL.
- [ ] **Step 3: Implement** `shrinkStoredStep`, the route beside `action=sketches` (`return await` inside the `try`), the hook action and the button in the card (disabled while running, with the running count; German labels).
- [ ] **Step 4: Release note** (new first entry: id = newest + 1 day, `date` the day it ships) as in the Global Constraints. **CLAUDE.md**: `shrinkPicture.ts` in the `api/_lib` list; the "Pictures of dishes" bullet (a picture is re-encoded before it is stored); the admin card bullet (the shrink button); the `account.ts` endpoint list (`shrink-pictures`).
- [ ] **Step 5: Full run**: `npm run lint`, `npm run build`, `npm run test`, `npx playwright test --trace off` → PASS.
- [ ] **Step 6: Commit** `Paintings: the admin can shrink the stored ones once`.
