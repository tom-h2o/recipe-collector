-- 0100: how a person wants amounts shown (docs/design/2026-12-23-amounts-one-truth.md).
--
-- Amounts belong to the recipe; a translation supplies only the words. Units
-- nobody uses here (cups, ounces, pounds) are shown as grams or millilitres
-- with "≈" unless the person chose to see them as the recipe writes them.
-- A person's own row only, like temperature_unit; the existing policies
-- already keep everyone to their own row and off row 1 (settings_update, 0020).
--
-- No CHECK constraint: the app reads anything but 'original' as metric, and
-- a constraint here would stop an older build's upsert (see 0051).

alter table public.settings
  add column if not exists unit_system text;

comment on column public.settings.unit_system is
  'How amounts are shown to this person: null or ''metric'' converts cups, ounces and pounds to grams or millilitres with "≈"; ''original'' shows them as the recipe writes them. Person''s own row only (0100).';
