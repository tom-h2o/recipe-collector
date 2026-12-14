-- When Gemini finished a picture's batch, for Admin → System → Pictures of
-- dishes, which shows how long Batch mode takes on average over the last
-- 7 days (the owner asked on 2026-12-14).
--
-- collected_at (0093) says when the app fetched a picture, which happens when
-- someone opens a recipe's overview or the admin card, or at night: it measures
-- us, not Gemini. The batch itself reports when it finished: its end time
-- where the SDK fills it (Google Cloud's platform only), else its last update,
-- which for a finished batch is the same moment. collectBatches() writes it on
-- the jobs of a batch once their pictures are stored (pictureBatch.ts).
--
-- null: collected before this migration, failed, or Gemini reported no time.
-- Written by the server only, like the rest of the table: the browser has
-- select on picture_jobs and nothing else (0093), which covers a new column.

alter table public.picture_jobs
  add column if not exists finished_at timestamptz;

comment on column public.picture_jobs.finished_at is
  'When Gemini finished the batch that painted this picture (its endTime, else updateTime). null: collected before 0094, failed, or no time reported. Written by the server only.';
