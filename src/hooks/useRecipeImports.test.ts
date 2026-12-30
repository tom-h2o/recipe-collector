import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

let rows: Record<string, unknown>[] = [];
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  for (const op of ['select', 'is', 'order', 'update', 'eq']) chain[op] = () => chain;
  chain.limit = async () => ({ data: rows, error: null });
  return { supabase: { from: () => chain } };
});

import { useRecipeImports } from './useRecipeImports';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const row = (over: Record<string, unknown>) => ({ id: 'i1', status: 'processing', recipe_id: null, error: null, page_count: 1, source: 'photos', created_at: ago(1), ...over });

beforeEach(() => { rows = []; });

describe('useRecipeImports', () => {
  // A function that was cut off never writes its end: the banner said
  // "Reading…" for ever, with nothing to close it.
  it('counts an import that has been reading for longer than the server can as failed', async () => {
    rows = [row({ id: 'old', created_at: ago(30) }), row({ id: 'new' })];
    const { result } = renderHook(() => useRecipeImports('u1'));
    await waitFor(() => expect(result.current.imports).toHaveLength(2));
    expect(result.current.processing.map((i) => i.id)).toEqual(['new']);
    expect(result.current.failed).toEqual([expect.objectContaining({ id: 'old', error: expect.stringContaining('interrupted') })]);
  });

  it('names the recipes that were just saved, whose tags may still be coming', async () => {
    const onSaved = vi.fn();
    rows = [row({ id: 'a', status: 'saved', recipe_id: 'r-a' }), row({ id: 'b', status: 'saved', recipe_id: 'r-b', created_at: ago(60) })];
    renderHook(() => useRecipeImports('u1', onSaved));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(['r-a']));
  });
});
