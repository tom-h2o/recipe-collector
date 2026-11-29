import { describe, it, expect } from 'vitest';
import { FOOD_FACTS, SIGNATURE, nextFact } from './foodFacts';

describe('the jar’s food facts', () => {
  it('has enough to stay fresh, no repeats, each short enough for a notice', () => {
    expect(FOOD_FACTS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(FOOD_FACTS).size).toBe(FOOD_FACTS.length);
    for (const fact of FOOD_FACTS) expect(fact.length).toBeLessThanOrEqual(140);
  });

  it('does not repeat the popular versions that turned out wrong', () => {
    const all = FOOD_FACTS.join(' ');
    expect(all).not.toMatch(/ketchup/i);
    expect(all).not.toMatch(/first vegetable/i);
  });

  it('carries the signature once', () => {
    expect(FOOD_FACTS.filter((f) => f === SIGNATURE)).toHaveLength(1);
  });

  it('never tells the same one twice in a row', () => {
    expect(nextFact(3, () => 3 / FOOD_FACTS.length).index).toBe(4);
    const last = FOOD_FACTS.length - 1;
    expect(nextFact(last, () => 0.9999).index).toBe(0);
    expect(nextFact(-1, () => 0).text).toBe(FOOD_FACTS[0]);
  });
});
