import { describe, expect, it } from 'vitest';
import cups from '@/i18n/de/cups';
import { CUP_LIST, cupEntry } from '../../shared/cupWeights';
import { CUP_LABELS } from './cupWeightLabels';

describe('the names of the cup list', () => {
  it('has one for every entry, and none for an entry that is gone', () => {
    expect(Object.keys(CUP_LABELS).sort()).toEqual(CUP_LIST.map((e) => e.id).sort());
  });

  // Whoever types a name off the list into "Try an ingredient" must land on it.
  it.each(CUP_LIST.map((e) => e.id))('%s is found by its own name, in English and German', (id) => {
    const words = (label: string) => label.replace(/ \(.*\)$/, '').split(/,| and | und /)[0].replace(/ of any other kind$/, '').replace(/^Andere /, '');
    for (const label of [CUP_LABELS[id], cups[CUP_LABELS[id]]]) expect(cupEntry(words(label))?.id, label).toBe(id);
  });
});
