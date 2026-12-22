-- Claude Opus 5.6 and Claude Sonnet 5.6 replace Opus 5.5 and Sonnet 5.5.
--
-- Same prices as the 5.5 models. Haiku stays on claude-haiku-5-5, which is
-- still the current Haiku. The ids are exact, from Anthropic's model list: a
-- guessed id would fail every call and the Gemini fallback would hide it.
--
-- Only the global row (id = 1) is read since 0068. Every task the admin had on
-- a 5.5 Opus or Sonnet moves to its 5.6 counterpart; every other choice (Haiku,
-- a Gemini model) is kept as it is. The main model moves with Sonnet.
--
-- What changes in behaviour is handled in api/_lib/claude.ts: both models can
-- end a structured answer with stop_reason "schema_enforcement_failed", which
-- is now an error retried on Claude and then answered by Gemini.

update public.settings
   set gemini_model = 'claude-sonnet-5-6'
 where id = 1
   and gemini_model = 'claude-sonnet-5-5';

update public.settings
   set task_models = replace(
         replace(task_models::text, '"claude-opus-5-5"', '"claude-opus-5-6"'),
         '"claude-sonnet-5-5"', '"claude-sonnet-5-6"'
       )::jsonb
 where id = 1
   and task_models is not null;
