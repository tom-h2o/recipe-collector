-- Ingredient parts: dough, filling, sauce.
--
-- An ingredient may now carry `group`, the part of the dish it belongs to
-- ("Teig", "Füllung"), as a key inside the `ingredients` JSON. No column and
-- no constraint change: chk_ingredients_format (0036) checks only that the
-- list holds objects with name and amount, and a row without `group` is a
-- recipe that is not divided into parts.
--
-- Before this, the extraction prompt had nowhere to put a part, and the model
-- wrote it into each ingredient's details: "für den Teig", "oder Tamarisauce,
-- für die Sauce". This moves exactly those phrases into `group` and out of
-- details. It is deliberately narrow:
--   * German "für den/die/das <part>" only, with <part> from a short list of
--     what a dish is made in parts of. "zum Anbraten", "für die Form" or
--     "for serving" say what an ingredient is for, not which part it is in.
--   * English "for the …" is left alone: in the recipes it appears in, it
--     marks two or three ingredients scattered through the list, not a part.
--   * An ingredient that already has a group is not touched, so running this
--     again changes nothing.
-- Checked against production on 2026-12-07 before writing: three recipes
-- (Franzbrötchen-Plätzchen, Dan Dan Nudeln, Chinesische Auberginen), none of
-- them translated.

create or replace function pg_temp.part_of(details text) returns text
language sql immutable as $$
  select (regexp_match(
    coalesce(details, ''),
    '(?:^|[,;]\s*)für (?:den|die|das) (Teig|Füllung|Sauce|Soße|Streusel|Boden|Belag|Guss|Glasur|Creme|Marinade|Dressing|Topping|Kruste)\s*(?=[,;]|$)',
    'i'
  ))[1]
$$;

create or replace function pg_temp.without_part(details text) returns text
language sql immutable as $$
  select regexp_replace(
    regexp_replace(
      coalesce(details, ''),
      '(^|\s*[,;]\s*)für (den|die|das) (Teig|Füllung|Sauce|Soße|Streusel|Boden|Belag|Guss|Glasur|Creme|Marinade|Dressing|Topping|Kruste)\s*(?=[,;]|$)',
      '',
      'i'
    ),
    '^[\s,;]+',
    ''
  )
$$;

update public.recipes r
set ingredients = (
  select jsonb_agg(
    case
      when x.value ? 'group' or pg_temp.part_of(x.value->>'details') is null then x.value
      else x.value
        || jsonb_build_object(
             'group', initcap(left(pg_temp.part_of(x.value->>'details'), 1)) || substr(pg_temp.part_of(x.value->>'details'), 2),
             'details', pg_temp.without_part(x.value->>'details')
           )
    end
    order by x.ord
  )
  from jsonb_array_elements(r.ingredients) with ordinality x(value, ord)
)
where jsonb_typeof(r.ingredients) = 'array'
  and exists (
    select 1 from jsonb_array_elements(r.ingredients) e
    where jsonb_typeof(e) = 'object'
      and not (e ? 'group')
      and pg_temp.part_of(e->>'details') is not null
  );
