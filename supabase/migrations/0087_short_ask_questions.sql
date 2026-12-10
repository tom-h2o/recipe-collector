-- "Ask about this recipe": each recipe's questions become one short question
-- per language, shown in full on its chip and asked as written. They used to
-- be a chip label ("Tofu nicht knusprig?", unclear what was asked) plus a
-- question up to 140 characters, too long to read in the field it was put in.
--
-- The stored ones are cleared so they are written again in the new form:
-- Admin -> System -> "Add search words and questions" fills every recipe whose
-- questions are null, leaving its tags, search words and look alone. Until it
-- has run, a recipe shows the general starting points.
update public.recipes set ask_questions = null where ask_questions is not null;
