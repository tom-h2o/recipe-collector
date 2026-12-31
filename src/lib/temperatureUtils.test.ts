import { describe, expect, it } from 'vitest';
import { convertTemperaturesInText } from './temperatureUtils';

describe('convertTemperaturesInText', () => {
  it('converts a single temperature into the other unit', () => {
    expect(convertTemperaturesInText('Bake at 350°F.', 'C')).toBe('Bake at 177°C.');
    expect(convertTemperaturesInText('Bei 180 °C backen', 'F')).toBe('Bei 356°F backen');
    expect(convertTemperaturesInText('Heat to 350 degrees Fahrenheit', 'C')).toBe('Heat to 177°C');
  });

  it('leaves a temperature already in the unit alone', () => {
    expect(convertTemperaturesInText('Bake at 180–200 °C', 'C')).toBe('Bake at 180–200 °C');
  });

  // Only the end next to the unit used to be converted: "350-191°C".
  it('converts both ends of a range', () => {
    expect(convertTemperaturesInText('Bake at 350-375°F', 'C')).toBe('Bake at 177-191°C');
    expect(convertTemperaturesInText('Bei 180–200 °C backen', 'F')).toBe('Bei 356–392°F backen');
    expect(convertTemperaturesInText('180 bis 200°C', 'F')).toBe('356 bis 392°F');
    expect(convertTemperaturesInText('350 to 375 degrees F', 'C')).toBe('177 to 191°C');
    expect(convertTemperaturesInText('350°-375°F', 'C')).toBe('177°-191°C');
    expect(convertTemperaturesInText('350°F-375°F', 'C')).toBe('177°C-191°C');
  });

  it('reads a decimal comma', () => {
    expect(convertTemperaturesInText('auf 37,5°C erwärmen', 'F')).toBe('auf 100°F erwärmen');
  });

  it('does not take a number before the temperature for a range', () => {
    expect(convertTemperaturesInText('Bake 2 trays at 350°F', 'C')).toBe('Bake 2 trays at 177°C');
  });
});
