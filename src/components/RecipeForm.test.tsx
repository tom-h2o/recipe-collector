import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Recipe } from '@/types';

/** Which pictures a saved recipe gets, from each way in. */

const apiFetch = vi.fn();
const upload = vi.fn();
const attach = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({}) } }));
vi.mock('@/lib/imageKind', () => ({ imageKind: async () => 'photo' }));
vi.mock('@/lib/imageUtils', () => ({ MAX_EXTRACT_PHOTOS: 6, encodePhotosForExtraction: async () => ['x'] }));
vi.mock('@/hooks/useRecipeImages', () => ({
  uploadRecipeImage: (file: File) => upload(file),
  attachRecipeImages: (...args: unknown[]) => attach(...args),
  addCoverToGallery: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { RecipeForm } = await import('./RecipeForm');

const READ = { title: 'Linsensuppe', instructions: 'Kochen.', ingredients: [{ amount: '200 g', name: 'Linsen', details: '' }] };
const answer = (ok: boolean, body: unknown) => ({ ok, status: ok ? 200 : 422, json: async () => body });
const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

const stored = {
  id: 'r1', title: 'Linsensuppe', description: '', ingredients: READ.ingredients, instructions: 'Kochen.',
  image_url: 'https://site.example/alt.jpg', servings: 4, tags: [], cover_shows_dish: false, user_id: 'me',
} as unknown as Recipe;

const onSave = vi.fn();
const fileInputs = () => [...document.querySelectorAll<HTMLInputElement>('input[type=file]')];
const pick = (input: HTMLInputElement, files: File[]) => fireEvent.change(input, { target: { files } });
/** The import's photo input takes several files, the editor's picture one. */
const photoInput = () => fileInputs().find((i) => i.multiple)!;
const pictureInput = () => fileInputs().find((i) => !i.multiple && i.accept.includes('image/jpeg'))!;

function open(editingRecipe: Recipe | null = null) {
  render(<RecipeForm isOpen editingRecipe={editingRecipe} onClose={() => {}} onSave={onSave} userId="me" />);
}

const submitButton = (name: RegExp) => screen.getByRole('button', { name });
async function editorOpen() {
  await waitFor(() => expect(screen.getByLabelText('Title')).toBeTruthy(), { timeout: 3000 });
}

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  Element.prototype.scrollIntoView = () => {};
  upload.mockImplementation(async (f: File) => ({ url: `https://us.example/${f.name}`, storagePath: f.name }));
  onSave.mockResolvedValue('new-1');
});

describe('RecipeForm: pictures of a new recipe', () => {
  // Photos that could not be read, then the same recipe from its page: the
  // photos were still uploaded and, without a picture on the page, the cover.
  it('leaves photos that were not read out of a recipe read from its page', async () => {
    open();
    fireEvent.click(submitButton(/^From photos/));
    pick(photoInput(), [file('blurry.jpg')]);
    apiFetch.mockResolvedValueOnce(answer(false, { error: 'No recipe could be read from this picture.' }));
    fireEvent.click(submitButton(/^Read recipe/));
    await screen.findByRole('alert');

    fireEvent.click(submitButton(/^Back/));
    fireEvent.click(submitButton(/^From a website/));
    fireEvent.change(document.querySelector('input[type=url]')!, { target: { value: 'https://site.example/suppe' } });
    apiFetch.mockResolvedValueOnce(answer(true, { ...READ, image_url: '' }));
    fireEvent.click(submitButton(/^Read recipe/));
    await editorOpen();
    fireEvent.click(submitButton(/^Save Recipe/));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(upload).not.toHaveBeenCalled();
    expect(onSave.mock.calls[0][0].image_url).toBe('');
  });

  it('a recipe read from photos keeps them, not the picture of a page read before', async () => {
    open();
    fireEvent.click(submitButton(/^From a website/));
    fireEvent.change(document.querySelector('input[type=url]')!, { target: { value: 'https://site.example/suppe' } });
    apiFetch.mockResolvedValueOnce(answer(true, { ...READ, image_url: 'https://site.example/suppe.jpg' }));
    fireEvent.click(submitButton(/^Read recipe/));
    await editorOpen();
    fireEvent.click(submitButton(/^Back/));
    if (!document.querySelector('input[type=file][multiple]') || screen.queryByRole('button', { name: /^From photos/ })) {
      fireEvent.click(submitButton(/^From photos/));
    }
    pick(photoInput(), [file('card.jpg')]);
    apiFetch.mockResolvedValueOnce(answer(true, READ));
    fireEvent.click(submitButton(/^Read recipe/));
    await editorOpen();
    fireEvent.click(submitButton(/^Save Recipe/));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].image_url).toBe('https://us.example/card.jpg');
  });

  it('a picture chosen in the editor is the cover, and the pages read are kept beside it', async () => {
    open();
    fireEvent.click(submitButton(/^From photos/));
    pick(photoInput(), [file('page.jpg')]);
    apiFetch.mockResolvedValueOnce(answer(true, READ));
    fireEvent.click(submitButton(/^Read recipe/));
    await editorOpen();
    pick(pictureInput(), [file('dish.jpg')]);
    fireEvent.click(submitButton(/^Save Recipe/));

    await waitFor(() => expect(attach).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].image_url).toBe('https://us.example/dish.jpg');
    expect(attach.mock.calls[0][2].map((g: { storagePath: string }) => g.storagePath)).toEqual(['dish.jpg', 'page.jpg']);
  });
});

describe('RecipeForm: a new picture for a recipe there is', () => {
  // The old cover was a handwritten card (cover_shows_dish false), so the
  // painting stayed on screen and the new picture was never seen.
  it('counts as the dish, since someone chose it', async () => {
    open(stored);
    fireEvent.change(document.querySelector('#image')!, { target: { value: 'https://site.example/neu.jpg' } });
    fireEvent.click(submitButton(/^Update Recipe/));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ image_url: 'https://site.example/neu.jpg', cover_shows_dish: true });
  });

  it('says nothing about the picture when it did not change', async () => {
    open(stored);
    fireEvent.click(submitButton(/^Update Recipe/));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('cover_shows_dish');
  });
});

/** What a cup weighs, as the AI estimated it while reading, belongs to one ingredient. */
describe('RecipeForm: the estimate of what a cup weighs', () => {
  const PEPPER = { amount: '1 cup', name: 'red pepper', details: 'diced', cup_grams: 150 };

  it('is saved with a recipe that was read in', async () => {
    open();
    fireEvent.click(submitButton(/^From a website/));
    fireEvent.change(document.querySelector('input[type=url]')!, { target: { value: 'https://site.example/peperonata' } });
    apiFetch.mockResolvedValueOnce(answer(true, { ...READ, ingredients: [PEPPER], image_url: '' }));
    fireEvent.click(submitButton(/^Read recipe/));
    await editorOpen();
    fireEvent.change(screen.getByLabelText('Amount for ingredient 1'), { target: { value: '2 cups' } });
    fireEvent.click(submitButton(/^Save Recipe/));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].ingredients).toEqual([{ ...PEPPER, amount: '2 cups' }]);
  });

  it('goes when the row becomes another ingredient, and the others keep theirs', async () => {
    open({ ...stored, ingredients: [PEPPER, { ...PEPPER, name: 'courgette', cup_grams: 125 }] } as unknown as Recipe);
    await editorOpen();
    fireEvent.change(screen.getByLabelText('Ingredient 1'), { target: { value: 'spinach' } });
    fireEvent.click(submitButton(/^Update Recipe/));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const saved = onSave.mock.calls[0][0].ingredients;
    expect(saved[0]).not.toHaveProperty('cup_grams');
    expect(saved[1].cup_grams).toBe(125);
  });
});
