import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import sharp from 'sharp';

/**
 * The one-time shrink of stored paintings: POST /api/account?action=shrink-pictures
 * downloads a few distinct .jpg/.jpeg files named by scene pictures, re-encodes
 * each, and replaces it in place only when at least 20 % smaller. Nothing is
 * ever lost to it: a failed download or upload leaves the file as it was.
 */

const ADMIN = '00000000-0000-4000-8000-00000000000a';

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  userId: vi.fn<() => Promise<string | null>>(),
  db: null as unknown as ReturnType<typeof fakeDatabase>,
}));

/** Scene pictures plus a bucket that keeps bytes, with failures on demand. */
function fakeDatabase(rows: Row[], files: Record<string, Uint8Array>) {
  const downloads: string[] = [];
  const uploads: { path: string; options: Record<string, unknown> }[] = [];
  const failDownload = new Set<string>();
  const failUpload = new Set<string>();
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let window: [number, number] | null = null;
    const chain = {
      select: () => chain,
      gt: (c: string, v: string) => { filters.push((r) => String(r[c] ?? '') > v); return chain; },
      not: (c: string, op: string, v: unknown) => {
        if (op !== 'is') throw new Error(`not.${op} is not faked`);
        filters.push((r) => (r[c] ?? null) !== v);
        return chain;
      },
      order: () => chain,
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
        if (table !== 'scene_pictures') return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        const hit = rows.filter((r) => filters.every((f) => f(r))).sort((a, b) => String(a.storage_path).localeCompare(String(b.storage_path)));
        const page = window ? hit.slice(window[0], window[1] + 1) : hit;
        return Promise.resolve({ data: page.map((r) => ({ ...r })), error: null }).then(resolve, reject);
      },
    };
    return chain;
  };
  const storage = {
    from: () => ({
      download: async (path: string) => {
        downloads.push(path);
        if (failDownload.has(path) || !files[path]) return { data: null, error: { message: 'not found' } };
        return { data: new Blob([files[path]]), error: null };
      },
      upload: async (path: string, bytes: Uint8Array, options: Record<string, unknown>) => {
        uploads.push({ path, options });
        if (failUpload.has(path)) return { data: null, error: { message: 'refused' } };
        files[path] = bytes;
        return { data: { path }, error: null };
      },
    }),
  };
  const supabase = {
    from,
    storage,
    rpc: async () => ({ data: null, error: { message: 'no function' } }),
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: `${id}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }) } },
  };
  return { supabase, files, downloads, uploads, failDownload, failUpload };
}

vi.mock('./_lib/supabase.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./_lib/supabase.js')>();
  return { ...real, getUserId: () => h.userId(), getServerSupabase: () => h.db.supabase };
});
vi.mock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));

import handler from './account';

function call(body?: unknown, user = true) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method: 'POST', query: { action: 'shrink-pictures' }, headers: { authorization: user ? 'Bearer t' : '' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

const noise = () => sharp({ create: { width: 640, height: 480, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } });
let large: Uint8Array;
let small: Uint8Array;
let png: Uint8Array;

const row = (path: string): Row => ({ id: `row-${path}`, storage_path: path });

function setup(paths: string[], extra: Row[] = []) {
  const files: Record<string, Uint8Array> = {};
  for (const p of paths) files[p] = p.endsWith('.png') ? png : p.includes('small') ? small : large;
  h.db = fakeDatabase([...paths.map(row), ...extra], files);
}

beforeEach(async () => {
  vi.clearAllMocks();
  process.env.ADMIN_USER_ID = ADMIN;
  h.userId.mockResolvedValue(ADMIN);
  large = new Uint8Array(await noise().jpeg({ quality: 100 }).toBuffer());
  small = new Uint8Array(await noise().jpeg({ quality: 30 }).toBuffer());
  png = new Uint8Array(await noise().png().toBuffer());
});

describe('POST /api/account?action=shrink-pictures', () => {
  it('refuses anyone but the admin', async () => {
    h.userId.mockResolvedValue('00000000-0000-4000-8000-000000000bad');
    setup(['sketches/a.jpg']);
    const res = await call({});
    expect(res.statusCode).toBe(403);
    expect(h.db.downloads).toEqual([]);
  });

  it('replaces a large JPEG in place, with upsert, and counts the saving', async () => {
    setup(['sketches/a.jpg']);
    const res = await call({});
    expect(res.statusCode).toBe(200);
    const body = res.body as { checked: number; shrunk: number; savedBytes: number; failed: string[]; next: string | null };
    expect([body.checked, body.shrunk, body.failed]).toEqual([1, 1, []]);
    expect(h.db.uploads).toEqual([{ path: 'sketches/a.jpg', options: { contentType: 'image/jpeg', upsert: true } }]);
    expect(body.savedBytes).toBe(large.length - h.db.files['sketches/a.jpg'].length);
    expect(body.savedBytes).toBeGreaterThan(0);
  });

  it('checks but does not replace a file that is already small', async () => {
    setup(['sketches/small.jpg']);
    const body = (await call({})).body as { checked: number; shrunk: number; savedBytes: number };
    expect([body.checked, body.shrunk, body.savedBytes]).toEqual([1, 0, 0]);
    expect(h.db.uploads).toEqual([]);
  });

  it('never reads a PNG, and a .jpeg path counts', async () => {
    setup(['sketches/old.png', 'sketches/b.jpeg']);
    const body = (await call({})).body as { checked: number; shrunk: number };
    expect([body.checked, body.shrunk]).toEqual([1, 1]);
    expect(h.db.downloads).toEqual(['sketches/b.jpeg']);
  });

  it('downloads and replaces a file several rows name once', async () => {
    setup(['sketches/a.jpg'], [row('sketches/a.jpg'), row('sketches/a.jpg')]);
    const body = (await call({})).body as { checked: number; shrunk: number };
    expect([body.checked, body.shrunk]).toEqual([1, 1]);
    expect(h.db.downloads).toEqual(['sketches/a.jpg']);
    expect(h.db.uploads).toHaveLength(1);
  });

  it('reports a failed download and still does the next file', async () => {
    setup(['sketches/a.jpg', 'sketches/b.jpg']);
    h.db.failDownload.add('sketches/a.jpg');
    const body = (await call({})).body as { checked: number; shrunk: number; failed: string[] };
    expect(body.failed).toEqual(['sketches/a.jpg']);
    expect(body.shrunk).toBe(1);
    expect(h.db.uploads.map((u) => u.path)).toEqual(['sketches/b.jpg']);
  });

  it('reports a failed upload and leaves the file as it was', async () => {
    setup(['sketches/a.jpg', 'sketches/b.jpg']);
    h.db.failUpload.add('sketches/a.jpg');
    const body = (await call({})).body as { shrunk: number; failed: string[]; savedBytes: number };
    expect(body.failed).toEqual(['sketches/a.jpg']);
    expect(body.shrunk).toBe(1);
    expect(h.db.files['sketches/a.jpg']).toBe(large);
  });

  it('takes five files a request, answers where it stopped, and null when none are left', async () => {
    setup(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => `sketches/${n}.jpg`));
    const first = (await call({})).body as { checked: number; next: string | null };
    expect([first.checked, first.next]).toEqual([5, 'sketches/e.jpg']);
    const second = (await call({ after: first.next })).body as { checked: number; next: string | null };
    expect([second.checked, second.next]).toEqual([2, 'sketches/g.jpg']);
    const third = (await call({ after: second.next })).body as { checked: number; next: string | null };
    expect([third.checked, third.next]).toEqual([0, null]);
  });

  it('replaces nothing the second time over the same files', async () => {
    setup(['sketches/a.jpg', 'sketches/b.jpg']);
    expect(((await call({})).body as { shrunk: number }).shrunk).toBe(2);
    h.db.uploads.length = 0;
    const again = (await call({})).body as { checked: number; shrunk: number; savedBytes: number };
    expect([again.checked, again.shrunk, again.savedBytes]).toEqual([2, 0, 0]);
    expect(h.db.uploads).toEqual([]);
  });

  it('refuses a body it does not know', async () => {
    setup([]);
    expect((await call({ limit: 500 })).statusCode).toBe(400);
  });
});
