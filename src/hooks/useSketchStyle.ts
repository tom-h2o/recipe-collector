import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DEFAULT_SKETCH_STYLE, isPictureStyle } from '../../shared/sketchPrompt';

/**
 * The style new pictures of dishes are made in (settings.sketch_style on the
 * global row, migration 0092), which everyone may read: Admin → Recipes copies
 * a recipe's drawing prompt in it, the prompt the server sends. The first
 * style until known, and when the column is not there yet, as on the server.
 */
export function useSketchStyle(): string {
  const [style, setStyle] = useState(DEFAULT_SKETCH_STYLE);
  useEffect(() => {
    let cancelled = false;
    supabase.from('settings').select('sketch_style').eq('id', 1).maybeSingle()
      .then(({ data, error }) => {
        const id = (data as { sketch_style?: unknown } | null)?.sketch_style;
        if (!cancelled && !error && isPictureStyle(id)) setStyle(id);
      }, () => { /* unknown: the first style */ });
    return () => { cancelled = true; };
  }, []);
  return style;
}
