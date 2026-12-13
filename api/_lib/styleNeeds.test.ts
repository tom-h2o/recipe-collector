import { describe, expect, it } from 'vitest';
import { MAX_TRIES, sceneNeeds, styleNeed } from './styleNeeds';

const job = (status: string, tries: number, style = 'cubism') => ({ style, status, tries });

describe('styleNeed', () => {
  it('needs nothing with a picture, or with a job waiting', () => {
    expect(styleNeed(true, [])).toBe('nothing');
    expect(styleNeed(true, [job('failed', 1)])).toBe('nothing');
    expect(styleNeed(false, [job('waiting', 1), job('failed', 1)])).toBe('nothing');
  });

  it('sends a failed job again while it may be tried, never a new one beside it', () => {
    expect(styleNeed(false, [job('failed', 1)])).toBe('resend');
    expect(styleNeed(false, [job('failed', MAX_TRIES), job('failed', MAX_TRIES - 1)])).toBe('resend');
  });

  it('needs a new job when no job can still bring it', () => {
    expect(styleNeed(false, [])).toBe('fresh');
    expect(styleNeed(false, [job('failed', MAX_TRIES)])).toBe('fresh');
    // Done, and its picture since deleted.
    expect(styleNeed(false, [job('done', 1)])).toBe('fresh');
  });
});

describe('sceneNeeds', () => {
  it('sorts a scene\'s seven styles into new jobs and jobs sent again', () => {
    const needs = sceneNeeds(['baroque', 'cezanne'], [
      job('waiting', 1, 'impressionism'),
      job('failed', 2, 'cubism'),
      job('failed', MAX_TRIES, 'pop'),
    ]);
    expect(needs).toEqual({ fresh: ['pop', 'modern', 'surprise'], resend: ['cubism'] });
  });
});
