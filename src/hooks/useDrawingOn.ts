import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/**
 * Whether the admin has drawing pictures on (settings.sketch_model on the
 * global row, migration 0085), which everyone may read. False until known,
 * and when the column is not there yet: the menu entry it gates then stays
 * hidden rather than offering something that cannot work.
 */
export function useDrawingOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    supabase.from('settings').select('sketch_model').eq('id', 1).maybeSingle()
      .then(({ data, error }) => {
        if (!cancelled) setOn(!error && Boolean((data as { sketch_model?: string | null } | null)?.sketch_model));
      }, () => { /* unknown: stays off */ });
    return () => { cancelled = true; };
  }, []);
  return on;
}
