import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');

describe('the snow on the name', () => {
  it('is laid out in the size it was drawn for, or it would lie beside the letters', () => {
    const svg = readFileSync(join(ROOT, 'public/wordmark-snow.svg'), 'utf8');
    const css = readFileSync(join(ROOT, 'src/index.css'), 'utf8');
    const [, width, height] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)!;
    const rule = css.match(/\[data-christmas\] \.wordmark::after \{[^}]+\}/)![0];
    expect(Number(rule.match(/width: ([\d.]+)em/)![1]) * 100).toBeCloseTo(Number(width), 0);
    expect(Number(rule.match(/height: ([\d.]+)em/)![1]) * 100).toBeCloseTo(Number(height), 5);
  });
});
