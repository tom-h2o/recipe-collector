import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PictureStyleId } from '../../shared/sketchPrompt.js';
import type { SceneRow } from './painting.js';

/**
 * Hands styles of a scene to Gemini's Batch mode. A stub until the batch is
 * built: it queues nothing, so a scene is painted in its owner's style only.
 */
export async function queueStyles(
  supabase: SupabaseClient,
  input: { scene: SceneRow; styles: PictureStyleId[]; model: string; userId: string | null; client?: GoogleGenAI },
): Promise<{ batchName: string | null; queued: number }> {
  void supabase;
  void input;
  return { batchName: null, queued: 0 };
}
