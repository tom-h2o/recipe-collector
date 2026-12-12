-- Sending a whole collection (0089).
--
-- A share carried one recipe. It may now carry a collection instead: the
-- recipient accepts it once and gets a collection of the same name holding
-- copies of its recipes (api/share.ts, api/_lib/collectionShare.ts). Same
-- table, same inbox, same rules as 0024 and 0074: the server writes every row
-- with the service key; the browser only reads, the sender their own rows and
-- the recipient by address.
--
-- recipe_title keeps what the inbox shows: a recipe's title, or here the
-- collection's name. collection_id has no foreign key, like recipe_id never
-- had one: deleting a collection must not break somebody's inbox.

alter table public.recipe_shares
  alter column recipe_id drop not null,
  add column if not exists collection_id uuid,
  add column if not exists recipe_count integer,
  add column if not exists preview_images text[];

-- One thing per share: a recipe or a collection, never both, never neither.
alter table public.recipe_shares
  add constraint recipe_shares_recipe_or_collection
  check ((recipe_id is null) <> (collection_id is null));

comment on column public.recipe_shares.collection_id is
  'The sender''s collection, when a whole collection was sent (0089). Its content is read when the share is accepted.';
comment on column public.recipe_shares.recipe_count is
  'How many of the sender''s own recipes the collection held when it was sent, for the inbox.';
comment on column public.recipe_shares.preview_images is
  'Up to four of the sender''s own photos (shared/photoUrl.ts), for the inbox cover. Never another address: it would load unasked and could be a tracking pixel.';
