/**
 * The image models a drawing of a dish may be made with, offered to the admin
 * in Admin → System. Gemini only: Claude makes no pictures. None has a free
 * allowance, so the Gemini key needs billing before any of them answers.
 *
 * Ids and prices as Google listed them on 2026-12-10 (one picture at 1K,
 * standard, not batch). Not called from this repository yet: the first real
 * drawing is the test of each id.
 */
export interface SketchModel {
  id: string;
  label: string;
  /** US cents per picture, for the admin's choice; not used to count anything. */
  centsPerPicture: number;
}

export const SKETCH_MODELS: SketchModel[] = [
  { id: 'gemini-3.1-flash-lite-image', label: 'Nano Banana 2 Lite', centsPerPicture: 3.4 },
  { id: 'gemini-nano-banana-3', label: 'Nano Banana 3', centsPerPicture: 3.4 },
  { id: 'gemini-3.1-flash-image', label: 'Nano Banana 2', centsPerPicture: 6.7 },
  { id: 'gemini-3-pro-image', label: 'Nano Banana Pro', centsPerPicture: 13.4 },
];

export const SKETCH_MODEL_IDS = SKETCH_MODELS.map((m) => m.id);

export function isSketchModel(id: unknown): id is string {
  return typeof id === 'string' && SKETCH_MODEL_IDS.includes(id);
}
