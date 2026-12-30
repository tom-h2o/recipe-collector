import { useState, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { msg, t, translateMessage } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api';
import { DEFAULT_MODEL } from '@/lib/constants';
import type { AppSettings } from '@/types';
import { newStyleSeed } from '@/lib/pictureStyles';
import { DEFAULT_SKETCH_STYLE, RANDOM_STYLE, isPictureStyle, isStyleSetting, type PictureStyleId, type StyleSetting } from '../../shared/sketchPrompt';

/**
 * The settings row that holds the AI models for everyone (GLOBAL_SETTINGS_ID in
 * api/_lib/supabase.ts). Models are the admin's choice, not a preference:
 * every user reads them from here (RLS settings_select allows it, nothing lets
 * a user write it), and only the admin can change them, through
 * POST /api/account?action=models. A user's own row holds temperature_unit and
 * sketch_style, the person's style of pictures (null: none chosen, the
 * admin's default on row 1 stands in), which may also be Random, dealt by
 * the row's sketch_seed (migration 0095).
 */
const GLOBAL_SETTINGS_ID = 1;

/** A stored style the app offers; `marker` (the first style) and anything unknown count as unset. */
function offeredStyle(value: unknown): PictureStyleId | null {
  return isPictureStyle(value) ? value : null;
}

/** A person's own setting: a style or Random. Random is never the admin's default, which goes through offeredStyle(). */
function ownSetting(value: unknown): StyleSetting | null {
  return isStyleSetting(value) ? value : null;
}

/** The database does not have this column yet (the minutes before the migration job). */
function missingColumn(error: { code?: string; message?: string }, column: string): boolean {
  return (error.code === 'PGRST204' || error.code === '42703') && (error.message ?? '').includes(column);
}

type ReadError = { code?: string; message?: string } | null | undefined;

/** A read that got no answer. No row at all (PGRST116) is an answer: nothing chosen yet. */
function notRead(error: ReadError): boolean {
  return !!error && error.code !== 'PGRST116';
}

/** When to ask again after a read that failed. */
const RETRY_AFTER_MS = [1_000, 4_000];

function sameModels(a: AppSettings, b: AppSettings): boolean {
  return a.gemini_model === b.gemini_model
    && JSON.stringify(a.task_models ?? {}) === JSON.stringify(b.task_models ?? {});
}

export function useSettings(userId?: string | null) {
  const [settings, setSettings] = useState<AppSettings>({
    gemini_model: DEFAULT_MODEL,
    task_models: {},
    temperature_unit: 'C',
    unit_system: null,
    sketch_style: null,
    default_sketch_style: DEFAULT_SKETCH_STYLE,
  });
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  // What is saved now, for telling whether a save changes the models.
  const current = useRef(settings);
  useEffect(() => { current.current = settings; }, [settings]);

  // Whether what is shown was read from the database. While it was not, the
  // values are the code's defaults, and saving them would write them over what
  // the person (or, for the models, the admin) had chosen.
  const unread = useRef(false);
  const readSeq = useRef(0);

  /** Reads both rows once; false when either gave no answer (what was shown stays for that one). */
  const readOnce = useCallback(async (id: string, seq: number): Promise<boolean> => {
    const readOwn = (columns: string) => supabase.from('settings').select(columns).eq('user_id', id).single();
    const [first, global] = await Promise.all([
      readOwn('temperature_unit, sketch_style, unit_system'),
      supabase.from('settings').select('gemini_model, task_models, sketch_style').eq('id', GLOBAL_SETTINGS_ID).single(),
    ]);
    // Before migration 0100 the row has no unit_system: read the rest without it.
    const own = (first.error && missingColumn(first.error, 'unit_system')
      ? await readOwn('temperature_unit, sketch_style')
      : first) as { data: { temperature_unit?: unknown; sketch_style?: unknown; unit_system?: unknown } | null; error?: ReadError };
    if (seq !== readSeq.current) return true;
    const ownFailed = notRead(own.error);
    const globalFailed = notRead(global.error);
    const unit = own.data?.temperature_unit;
    const models = global.data;

    // A row that is not there falls back to the code default, which is also
    // what the server does.
    setSettings((shown) => ({
      ...(globalFailed
        ? { gemini_model: shown.gemini_model, task_models: shown.task_models, default_sketch_style: shown.default_sketch_style }
        : {
            gemini_model: models?.gemini_model || DEFAULT_MODEL,
            // jsonb arrives as an object; anything else is treated as "no overrides"
            // rather than trusted, so a bad value cannot break every AI call.
            task_models:
              models?.task_models && typeof models.task_models === 'object' && !Array.isArray(models.task_models)
                ? models.task_models
                : {},
            default_sketch_style: offeredStyle(models?.sketch_style) ?? DEFAULT_SKETCH_STYLE,
          }),
      ...(ownFailed
        ? { temperature_unit: shown.temperature_unit, unit_system: shown.unit_system, sketch_style: shown.sketch_style }
        : {
            temperature_unit: unit === 'C' || unit === 'F' ? unit : 'C',
            unit_system: own.data?.unit_system === 'original' ? 'original' : null,
            sketch_style: ownSetting(own.data?.sketch_style),
          }),
    }));
    return !ownFailed && !globalFailed;
  }, []);

  const fetchSettings = useCallback(async () => {
    if (!userId) return; // No user — keep code defaults, API uses server-side settings
    const seq = ++readSeq.current;
    unread.current = true;
    for (const wait of [0, ...RETRY_AFTER_MS]) {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      if (seq !== readSeq.current) return;
      if (await readOnce(userId, seq)) {
        if (seq === readSeq.current) unread.current = false;
        return;
      }
    }
  }, [userId, readOnce]);

  /**
   * Saves the temperature unit and the style of pictures to the user's own
   * row (true when that worked) and, when the models
   * differ from what is saved, sends them to the admin endpoint. The server
   * refuses that for anyone but the admin; Settings only offers the controls
   * to the admin, so for everyone else the models never differ.
   *
   * Choosing Random deals anew: a new sketch_seed goes with it. Saving again
   * while Random stands (the unit changed) keeps the deal; Shuffle again
   * (usePictureStyle) is the way to a new one. Before migration 0095 has run
   * the row has no sketch_seed, and the save is sent again without it.
   */
  const saveSettings = useCallback(
    async (updated: AppSettings): Promise<boolean> => {
      setIsSavingSettings(true);
      try {
        if (!userId) {
          toast.error(t('You must be signed in to save settings.'));
          return false;
        }
        if (unread.current) {
          // Read them now, so that the next save starts from what is stored.
          const seq = ++readSeq.current;
          if (await readOnce(userId, seq)) unread.current = false;
          toast.error(t('Your settings had not been loaded, so nothing was saved. Check them and save again.'));
          return false;
        }

        const row: Record<string, unknown> = {
          user_id: userId,
          temperature_unit: updated.temperature_unit,
          sketch_style: updated.sketch_style ?? null,
          unit_system: updated.unit_system === 'original' ? 'original' : null,
        };
        const dealsAnew = updated.sketch_style === RANDOM_STYLE && current.current.sketch_style !== RANDOM_STYLE;
        if (dealsAnew) row.sketch_seed = newStyleSeed();
        const write = (values: Record<string, unknown>) => supabase.from('settings').upsert({ ...values }, { onConflict: 'user_id' });
        let { error } = await write(row);
        // A column a migration has not added yet is left out and the rest saved.
        for (const column of ['unit_system', 'sketch_seed']) {
          if (error && column in row && missingColumn(error, column)) {
            delete row[column];
            ({ error } = await write(row));
          }
        }
        if (error) {
          toast.error(t('Failed to save settings: {message}', { message: translateMessage(error.message) }));
          return false;
        }

        const before = current.current;
        if (!sameModels(updated, before)) {
          let message: string | null = null;
          try {
            const res = await apiFetch('/api/account?action=models', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ gemini_model: updated.gemini_model, task_models: updated.task_models ?? {} }),
            });
            if (!res.ok) {
              const body = await res.json().catch(() => ({}));
              message = (body as { error?: string }).error || `HTTP ${res.status}`;
            }
          } catch (err) {
            message = err instanceof Error ? err.message : msg('Network error');
          }
          if (message) {
            // The unit was saved; the models were not, so keep showing the old ones.
            setSettings({ ...before, temperature_unit: updated.temperature_unit, unit_system: updated.unit_system ?? null, sketch_style: updated.sketch_style ?? null });
            toast.error(t('Failed to save the AI models: {message}', { message: translateMessage(message) }));
            return true;
          }
        }

        setSettings(updated);
        toast.success(t('Settings saved!'));
        return true;
      } finally {
        setIsSavingSettings(false);
      }
    },
    [userId, readOnce],
  );

  return { settings, isSavingSettings, fetchSettings, saveSettings };
}
