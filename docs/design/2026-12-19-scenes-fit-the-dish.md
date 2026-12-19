# Scenes that fit the dish

Approved in conversation on 2026-12-19.

## Why

A scene is the text every style of a recipe's picture is painted from. It is
written from a direction: a viewpoint, a moment and a place, each drawn from a
fixed list by a hash, without looking at the dish. The model then bends the
draw to fit: noodles got "fresh from the oven" (the tofu "just came out of the
oven", a baking tray behind it), a bean stew the same, cookies "a kitchen
counter next to the stove". The dish itself was always in the prompt (title,
how it looks, what lies beside it); what was wrong was the draw.

## What changes

- **Viewpoint**: drawn as before, never the previous scene's. It suits any dish.
- **Moment and place**: every entry says which kinds of dish it suits; most
  suit all. The kinds come from the recipe's tags (`dishKinds()`):
  `Baking` → baked and from the oven; `Casserole` → hot and from the oven;
  `Soup`, `Pasta`, `One-Pot`, `Grilling`, `Comfort Food` → hot;
  `Salad`, and `Dessert` without `Baking` → cold; `Breakfast` → breakfast.
  A recipe with none of these gets only the entries that suit everything.
- **Three candidates** each for moment and place, drawn from the entries that
  suit the dish, never the previous scene's. The one scene call chooses the
  one that suits the dish best and names it in its answer (`moment`, `place`).
  An answer naming something not offered falls back to the first candidate;
  the scene is not refused for it.
- The stored `direction` stays "viewpoint; moment; place", now with what was
  chosen, so New scene keeps stepping away from it.
- New entries: "cooling after baking", "chilled, just out of the fridge",
  "on a wire cooling rack on the counter", "on a table set for afternoon
  coffee". "Half eaten, a piece already taken" becomes "a portion already
  taken", which suits a soup too.

## Not changed

One text call per scene, the same allowance, the seven styles painted from the
one scene, existing scenes, Creative's own picture text (it still reads the
scene's direction).

## Approaches considered

1. Let the model choose moment and place freely: simplest, but it would pick
   its favourite every time, which is how scenes looked alike before the lists.
2. Filter the lists by the kind of dish and keep one draw: no impossible
   picks, but chance still decides between a garden and a coffee table for a cake.
3. **Both: filter, then three candidates for the model to choose from** (chosen).
