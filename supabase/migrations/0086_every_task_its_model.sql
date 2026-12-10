-- Every AI task gets its own model on the global row.
--
-- Settings no longer offers a "main model": once every task had a model of
-- its own (0069, and "Use recommended"), changing it only moved the one task
-- without an entry, "Ask about this recipe". Each task that has no entry now
-- gets the model it was running on, so nothing changes in what runs.
-- gemini_model itself stays, as the fallback for a task added later (modelFor).
-- The list of tasks is AI_TASK_IDS in api/_lib/supabase.ts.
update public.settings s
set task_models = coalesce(s.task_models, '{}'::jsonb) || (
  select coalesce(jsonb_object_agg(task, s.gemini_model), '{}'::jsonb)
  from unnest(array['extract', 'photo', 'tag', 'nutrition', 'translate', 'suggest', 'scale', 'shopping', 'ask']) as task
  where not coalesce(s.task_models, '{}'::jsonb) ? task
)
where s.id = 1 and s.gemini_model is not null;
