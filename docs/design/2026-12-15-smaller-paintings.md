# Smaller paintings (design, short)

Approved by the owner on 2026-12-15 ("Ja").

## Why

Gemini delivers each painting as a JPEG of 1152×864 pixels averaging 860 KB (70 files, 491–1115 KB, on 2026-12-14). The paintings were 59 of the bucket's 83 MB, and the recipe list loads them at full size: 24 cards can be 20 MB on a phone. Measured on six real paintings, re-encoding as JPEG at quality 85 (mozjpeg) at the same pixel size gives 195 KB on average (−77 %), with no difference visible at 1:1. WebP at quality 80 was no smaller than JPEG at 80.

## Goals

- A painting is re-encoded before it is stored, whether painted now or collected from Batch mode: JPEG, quality 85, mozjpeg, same pixel size.
- Paintings already stored can be shrunk once, from Admin → System → Pictures of dishes ("Shrink stored pictures"), a few files per request, each overwritten at the same address.
- Release note "Paintings load faster".

## Non-goals

- No thumbnails: on a phone a card is nearly the screen's width, so it needs nearly the full picture anyway.
- Photos (uploads, Shortcut photos, website pictures) are left as they are.
- No change to the image model, its size setting, or what a picture costs.

## Approaches

1. **JPEG at the same address** (chosen): the address and the file type stay the same, so no row in the database changes; link previews show JPEG everywhere.
2. WebP at new addresses: no smaller here, and every row naming a file (scene pictures, covers, gallery rows, copies) would have to be rewritten.

## Rules

- Re-encoding never loses a painting: if it fails, or the result is not smaller, the original is stored.
- The one-time shrink replaces a stored file only when the result is at least 20 % smaller, so running it again changes nothing. It leaves PNG files (the old marker drawings, about 100 KB each) alone. A file several rows name (copies) is shrunk once.
- Shrinking calls no AI and takes from no one's allowance.
- No "What's new" entry for the admin button; the release note is about the faster loading.
