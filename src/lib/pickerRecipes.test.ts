import { describe, expect, it } from 'vitest';
import { pickerSections, type PickerRecipe } from './pickerRecipes';

const recipe = (title: string, tags: string[] = [], is_favourite = false): PickerRecipe => ({
  id: title, title, image_url: null, servings: null, tags, is_favourite, preferred_language: null, user_id: 'u',
} as unknown as PickerRecipe);

describe('pickerSections', () => {
  const list = [
    recipe('Apple pancakes', ['Breakfast']),
    recipe('Bircher muesli', ['Breakfast', 'Vegetarian'], true),
    recipe('Chili', ['Dinner']),
    recipe('Dal', [], true),
    recipe('Eggs Benedict', ['Breakfast', 'Lunch']),
  ];

  it('puts the recipes tagged for the meal first, favourites first within', () => {
    const { matching, rest } = pickerSections(list, 'Breakfast');
    expect(matching.map((r) => r.title)).toEqual(['Bircher muesli', 'Apple pancakes', 'Eggs Benedict']);
    expect(rest.map((r) => r.title)).toEqual(['Dal', 'Chili']);
  });

  it('keeps every recipe: it sorts, it does not filter', () => {
    const { matching, rest } = pickerSections(list, 'Dinner');
    expect(matching.length + rest.length).toBe(list.length);
    expect(matching.map((r) => r.title)).toEqual(['Chili']);
  });

  it('has no first section for a meal nothing is tagged with', () => {
    const { matching, rest } = pickerSections(list, 'Snack');
    expect(matching).toEqual([]);
    expect(rest).toHaveLength(list.length);
  });

  it('copes with a row whose tags are missing', () => {
    const odd = { ...recipe('Odd'), tags: null } as unknown as PickerRecipe;
    expect(pickerSections([odd], 'Breakfast').rest).toEqual([odd]);
  });
});
