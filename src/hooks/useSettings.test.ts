import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

/**
 * Two rows are read: the user's own (temperature unit only) and the global row
 * id = 1 (the AI models, chosen by the admin for everyone). The mock answers
 * by which column the query filters on, so a hook that read models from the
 * user's row again would get the wrong answer here.
 */
const ownRow = vi.fn();
const globalRow = vi.fn();
const upsert = vi.fn();
const apiFetch = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (column: string) => ({ single: () => (column === 'id' ? globalRow() : ownRow()) }),
      }),
      upsert,
    }),
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m), success: (m: string) => toastSuccess(m) } }));

import { useSettings } from './useSettings';
import { DEFAULT_MODEL } from '@/lib/constants';

const ok = (body: unknown = {}) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  upsert.mockResolvedValue({ error: null });
  ownRow.mockResolvedValue({ data: null });
  globalRow.mockResolvedValue({ data: null });
  apiFetch.mockResolvedValue(ok());
});

describe('useSettings defaults', () => {
  it('starts from code defaults, not a stored snapshot', () => {
    const { result } = renderHook(() => useSettings('u1'));
    expect(result.current.settings).toEqual({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'C', unit_system: null, sketch_style: null, default_sketch_style: 'cezanne' });
  });

  it('only carries models and temperature unit', () => {
    // Regression guard: prompts used to live here. A non-empty seeded prompt was
    // written into the user's row on any save, pinning them to stale text that
    // had lost its language instructions. The list is pinned so anything else
    // added here has to be a deliberate decision.
    const { result } = renderHook(() => useSettings('u1'));
    expect(Object.keys(result.current.settings).sort()).toEqual(['default_sketch_style', 'gemini_model', 'sketch_style', 'task_models', 'temperature_unit', 'unit_system']);
  });
});

describe('fetchSettings', () => {
  it('takes the models from the global row and the unit from the user\'s own', async () => {
    globalRow.mockResolvedValue({ data: { gemini_model: 'gemini-4-hydrogen', task_models: { tag: 'gemini-3.5-flash-lite' } } });
    ownRow.mockResolvedValue({ data: { temperature_unit: 'F' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings).toEqual({
      gemini_model: 'gemini-4-hydrogen',
      task_models: { tag: 'gemini-3.5-flash-lite' },
      temperature_unit: 'F',
      unit_system: null,
      sketch_style: null,
      default_sketch_style: 'cezanne',
    });
  });

  it('reads the person\'s units, metric unless they chose the recipe\'s own (0100)', async () => {
    ownRow.mockResolvedValue({ data: { temperature_unit: 'C', unit_system: 'original' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings.unit_system).toBe('original');

    ownRow.mockResolvedValue({ data: { temperature_unit: 'C', unit_system: 'imperial' } });
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings.unit_system).toBeNull();
  });

  it('reads the rest of the row when the unit column is not there yet', async () => {
    ownRow
      .mockResolvedValueOnce({ data: null, error: { code: '42703', message: 'column settings.unit_system does not exist' } })
      .mockResolvedValueOnce({ data: { temperature_unit: 'F', sketch_style: 'cubism' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings.temperature_unit).toBe('F');
    expect(result.current.settings.sketch_style).toBe('cubism');
  });

  it('does not read models from the user\'s own row', async () => {
    // Since migration 0068 a model left on someone's row is ignored by the
    // server; showing it here would claim a model that is not running.
    ownRow.mockResolvedValue({ data: { temperature_unit: 'C', gemini_model: 'gemini-4-carbon', task_models: { tag: 'gemini-4-carbon' } } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings.gemini_model).toBe(DEFAULT_MODEL);
    expect(result.current.settings.task_models).toEqual({});
  });

  it('falls back to defaults for blank or malformed columns', async () => {
    globalRow.mockResolvedValue({ data: { gemini_model: '', task_models: ['not', 'a', 'map'] } });
    ownRow.mockResolvedValue({ data: { temperature_unit: '' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings).toEqual({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'C', unit_system: null, sketch_style: null, default_sketch_style: 'cezanne' });
  });

  it('does not query at all when signed out', async () => {
    const { result } = renderHook(() => useSettings(null));
    await act(async () => { await result.current.fetchSettings(); });
    expect(ownRow).not.toHaveBeenCalled();
    expect(globalRow).not.toHaveBeenCalled();
  });
});

describe('saveSettings', () => {
  it('writes only user_id and the unit to the user\'s own row', async () => {
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => {
      await result.current.saveSettings({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'F' });
    });
    expect(upsert).toHaveBeenCalledTimes(1);
    const [payload, options] = upsert.mock.calls[0];
    expect(payload).toEqual({ user_id: 'u1', temperature_unit: 'F', sketch_style: null, unit_system: null });
    expect(options).toEqual({ onConflict: 'user_id' });
  });

  it('leaves the models alone when they did not change', async () => {
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => {
      await result.current.saveSettings({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'F' });
    });
    expect(apiFetch).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalled();
  });

  it('sends changed models to the admin endpoint, never to the user\'s row', async () => {
    const { result } = renderHook(() => useSettings('u1'));
    const updated = { gemini_model: DEFAULT_MODEL, task_models: { tag: 'gemini-3.5-flash-lite' as const }, temperature_unit: 'C' as const };
    await act(async () => { await result.current.saveSettings(updated); });

    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [url, init] = apiFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/account?action=models');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ gemini_model: DEFAULT_MODEL, task_models: { tag: 'gemini-3.5-flash-lite' } });
    expect(upsert.mock.calls[0][0]).not.toHaveProperty('task_models');
    expect(result.current.settings).toEqual(updated);
  });

  it('keeps the saved models, and says so, when the server refuses the change', async () => {
    apiFetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: 'Forbidden' }) });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => {
      await result.current.saveSettings({ gemini_model: 'gemini-4-carbon', task_models: {}, temperature_unit: 'F' });
    });
    expect(result.current.settings).toEqual({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'F', unit_system: null, sketch_style: null, default_sketch_style: 'cezanne' });
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining('Forbidden'));
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('refuses to save when signed out', async () => {
    const { result } = renderHook(() => useSettings(null));
    await act(async () => {
      await result.current.saveSettings({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'F' });
    });
    expect(upsert).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
  });

  it('keeps the previous settings when the write fails', async () => {
    upsert.mockResolvedValue({ error: { message: 'nope' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => {
      await result.current.saveSettings({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'F' });
    });
    expect(result.current.settings.temperature_unit).toBe('C');
    expect(apiFetch).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
  });

  it('clears the saving flag even after a failure', async () => {
    upsert.mockResolvedValue({ error: { message: 'nope' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => {
      await result.current.saveSettings({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'C' });
    });
    await waitFor(() => expect(result.current.isSavingSettings).toBe(false));
  });
});

describe('the style of pictures (migration 0092)', () => {
  it('reads the person\'s own style and the admin\'s default, and treats marker or anything unknown as unset', async () => {
    ownRow.mockResolvedValue({ data: { temperature_unit: 'C', sketch_style: 'cubism' } });
    globalRow.mockResolvedValue({ data: { gemini_model: DEFAULT_MODEL, task_models: {}, sketch_style: 'baroque' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings.sketch_style).toBe('cubism');
    expect(result.current.settings.default_sketch_style).toBe('baroque');

    ownRow.mockResolvedValue({ data: { temperature_unit: 'C', sketch_style: 'marker' } });
    globalRow.mockResolvedValue({ data: { gemini_model: DEFAULT_MODEL, task_models: {}, sketch_style: 'marker' } });
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings.sketch_style).toBeNull();
    expect(result.current.settings.default_sketch_style).toBe('cezanne');
  });

  it('saves sketch_style on the own row together with the temperature unit, and says whether it saved', async () => {
    const { result } = renderHook(() => useSettings('u1'));
    let saved: boolean | undefined;
    await act(async () => {
      saved = await result.current.saveSettings({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'F', sketch_style: 'cubism', default_sketch_style: 'cezanne' });
    });
    expect(saved).toBe(true);
    expect(upsert.mock.calls[0][0]).toEqual({ user_id: 'u1', temperature_unit: 'F', sketch_style: 'cubism', unit_system: null });
    expect(result.current.settings.sketch_style).toBe('cubism');

    upsert.mockResolvedValue({ error: { message: 'nope' } });
    await act(async () => {
      saved = await result.current.saveSettings({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit: 'F', sketch_style: 'pop', default_sketch_style: 'cezanne' });
    });
    expect(saved).toBe(false);
  });
});

describe('Random (migration 0095)', () => {
  const settingsWith = (sketch_style: 'random' | 'cubism', temperature_unit: 'C' | 'F' = 'C') =>
    ({ gemini_model: DEFAULT_MODEL, task_models: {}, temperature_unit, sketch_style, default_sketch_style: 'cezanne' as const });
  const isSeed = (value: unknown) => Number.isInteger(value) && (value as number) > 0 && (value as number) <= 2 ** 31 - 1;

  it('reads Random as the person\'s own style, never as the admin\'s default', async () => {
    ownRow.mockResolvedValue({ data: { temperature_unit: 'C', sketch_style: 'random' } });
    globalRow.mockResolvedValue({ data: { gemini_model: DEFAULT_MODEL, task_models: {}, sketch_style: 'random' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.fetchSettings(); });
    expect(result.current.settings.sketch_style).toBe('random');
    expect(result.current.settings.default_sketch_style).toBe('cezanne');
  });

  it('choosing Random and saving writes sketch_style random with a new seed', async () => {
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.saveSettings(settingsWith('random')); });
    const first = upsert.mock.calls[0][0];
    expect(first).toEqual({ user_id: 'u1', temperature_unit: 'C', sketch_style: 'random', unit_system: null, sketch_seed: expect.any(Number) });
    expect(isSeed(first.sketch_seed)).toBe(true);
    expect(result.current.settings.sketch_style).toBe('random');

    // Saved again while Random stands (the unit changed): the deal stays.
    await act(async () => { await result.current.saveSettings(settingsWith('random', 'F')); });
    expect(upsert.mock.calls[1][0]).toEqual({ user_id: 'u1', temperature_unit: 'F', sketch_style: 'random', unit_system: null });

    // Another style, then Random again: a new deal.
    await act(async () => { await result.current.saveSettings(settingsWith('cubism', 'F')); });
    expect(upsert.mock.calls[2][0]).toEqual({ user_id: 'u1', temperature_unit: 'F', sketch_style: 'cubism', unit_system: null });
    await act(async () => { await result.current.saveSettings(settingsWith('random', 'F')); });
    expect(isSeed(upsert.mock.calls[3][0].sketch_seed)).toBe(true);
  });

  it('saves the person\'s units on their own row (0100)', async () => {
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.saveSettings({ ...settingsWith('cubism'), unit_system: 'original' }); });
    expect(upsert.mock.calls[0][0]).toEqual({ user_id: 'u1', temperature_unit: 'C', sketch_style: 'cubism', unit_system: 'original' });
    expect(result.current.settings.unit_system).toBe('original');
  });

  it('a save before the unit column exists saves the rest without it', async () => {
    upsert
      .mockResolvedValueOnce({ error: { code: 'PGRST204', message: "Could not find the 'unit_system' column of 'settings' in the schema cache" } })
      .mockResolvedValueOnce({ error: null });
    const { result } = renderHook(() => useSettings('u1'));
    let saved: boolean | undefined;
    await act(async () => { saved = await result.current.saveSettings({ ...settingsWith('cubism', 'F'), unit_system: 'original' }); });
    expect(saved).toBe(true);
    expect(upsert.mock.calls[1][0]).toEqual({ user_id: 'u1', temperature_unit: 'F', sketch_style: 'cubism' });
    expect(toastError).not.toHaveBeenCalled();
  });

  it('a save before the seed column exists retries without it', async () => {
    upsert
      .mockResolvedValueOnce({ error: { code: 'PGRST204', message: "Could not find the 'sketch_seed' column of 'settings' in the schema cache" } })
      .mockResolvedValueOnce({ error: null });
    const { result } = renderHook(() => useSettings('u1'));
    let saved: boolean | undefined;
    await act(async () => { saved = await result.current.saveSettings(settingsWith('random')); });
    expect(saved).toBe(true);
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[1][0]).toEqual({ user_id: 'u1', temperature_unit: 'C', sketch_style: 'random', unit_system: null });
    expect(toastError).not.toHaveBeenCalled();
    expect(result.current.settings.sketch_style).toBe('random');

    // A failure that does not name the seed is not retried.
    upsert.mockClear();
    upsert.mockResolvedValueOnce({ error: { code: '42501', message: 'new row violates row-level security policy for table "settings"' } });
    const other = renderHook(() => useSettings('u1'));
    await act(async () => { saved = await other.result.current.saveSettings(settingsWith('random')); });
    expect(saved).toBe(false);
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});

// A read that failed used to look like "nothing chosen": the app showed the
// defaults, and saving any one of them wrote all the others over what was stored.
describe('when the settings could not be read', () => {
  const lost = { data: null, error: { code: '', message: 'TypeError: Load failed' } };

  it('writes nothing over them, reads them again, and says so', async () => {
    vi.useFakeTimers();
    try {
      ownRow.mockResolvedValue(lost);
      globalRow.mockResolvedValue({ data: { gemini_model: DEFAULT_MODEL, task_models: { tag: 'claude-haiku-5-5' } } });
      const { result } = renderHook(() => useSettings('u1'));
      await act(async () => {
        const reading = result.current.fetchSettings();
        await vi.advanceTimersByTimeAsync(60_000);
        await reading;
      });

      ownRow.mockResolvedValue({ data: { temperature_unit: 'F', sketch_style: 'cubism' } });
      let saved: boolean | undefined;
      await act(async () => { saved = await result.current.saveSettings({ ...result.current.settings, unit_system: 'original' }); });
      expect(saved).toBe(false);
      expect(upsert).not.toHaveBeenCalled();
      expect(toastError).toHaveBeenCalled();
      // Now read, so the next save starts from what is stored.
      expect(result.current.settings).toMatchObject({ temperature_unit: 'F', sketch_style: 'cubism' });
      await act(async () => { saved = await result.current.saveSettings({ ...result.current.settings, unit_system: 'original' }); });
      expect(saved).toBe(true);
      expect(upsert.mock.calls[0][0]).toMatchObject({ temperature_unit: 'F', sketch_style: 'cubism', unit_system: 'original' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('never sends the default models over the admin\'s when only the global row failed', async () => {
    vi.useFakeTimers();
    try {
      ownRow.mockResolvedValue({ data: { temperature_unit: 'F' } });
      globalRow.mockResolvedValue(lost);
      const { result } = renderHook(() => useSettings('u1'));
      await act(async () => {
        const reading = result.current.fetchSettings();
        await vi.advanceTimersByTimeAsync(60_000);
        await reading;
      });
      await act(async () => { await result.current.saveSettings({ ...result.current.settings, task_models: { tag: 'claude-opus-5-6' } }); });
      expect(apiFetch).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks again by itself after a moment', async () => {
    vi.useFakeTimers();
    try {
      ownRow.mockResolvedValueOnce(lost).mockResolvedValue({ data: { temperature_unit: 'F' } });
      const { result } = renderHook(() => useSettings('u1'));
      await act(async () => {
        const reading = result.current.fetchSettings();
        await vi.advanceTimersByTimeAsync(10_000);
        await reading;
      });
      expect(result.current.settings.temperature_unit).toBe('F');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a person with no row yet has simply not chosen', async () => {
    ownRow.mockResolvedValue({ data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } });
    const { result } = renderHook(() => useSettings('u1'));
    await act(async () => { await result.current.fetchSettings(); });
    expect(ownRow).toHaveBeenCalledTimes(1);
    let saved: boolean | undefined;
    await act(async () => { saved = await result.current.saveSettings({ ...result.current.settings, temperature_unit: 'F' }); });
    expect(saved).toBe(true);
  });
});
