-- Items of a generated shopping list that the pantry already holds.
--
-- The list was compared with the pantry by exact text, so "Mehl" in the
-- pantry never matched "500 g Mehl" on the list, and the comparison almost
-- never fired. Generating now sends the pantry along and the AI, which merges
-- the list anyway, says which items the pantry covers (in any language or
-- form). Those rows are kept, marked here, and shown apart as "In your pantry"
-- with a way to buy them after all: the pantry has no amounts, so having some
-- is not proof of having enough.
--
-- The policies on shopping_list are per row owner (0040) and are unchanged.

alter table public.shopping_list
  add column if not exists in_pantry boolean not null default false;

comment on column public.shopping_list.in_pantry is
  'True for a generated item the pantry already holds, by the AI''s judgement; shown apart and not as something to buy. False once the person chooses to buy it after all.';
