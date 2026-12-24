import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { allPages, pageOf, url } from '../../../src/api/shared.ts';
import { num } from '../../../src/core/schema.ts';

describe('url', () => {
  it('leaves out null and keeps false, zero and empty text', () => {
    expect(url('games', '/v1/x', { a: null, b: false, c: 0, d: '' })).toBe('https://games.roblox.com/v1/x?b=false&c=0&d=');
  });

  it('never lets a value leave its place', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (text) => {
        const address = new URL(url('games', '/v1/x', { q: text, last: 1 }));
        expect(address.host).toBe('games.roblox.com');
        expect(address.pathname).toBe('/v1/x');
        expect([...address.searchParams.keys()]).toEqual(['q', 'last']);
        expect(address.searchParams.get('q')).toBe(text);
      }),
    );
  });
});

describe('pageOf', () => {
  it('skips odd entries and treats an empty cursor as the end', () => {
    expect(pageOf(num)({ data: [1, 'x', 2], nextPageCursor: 'more' })).toEqual({ data: [1, 2], next: 'more' });
    expect(pageOf(num)({ data: [], nextPageCursor: '' })).toEqual({ data: [], next: null });
    expect(pageOf(num)({ data: [] })).toEqual({ data: [], next: null });
  });
});

describe('allPages', () => {
  const book = (pages: number) => async (cursor: string | null) => {
    const page = Number(cursor ?? 0);
    return { data: [page], next: page + 1 < pages ? String(page + 1) : null };
  };

  it('reads to the end', async () => {
    const onPage = vi.fn((soFar: number[]) => soFar.length);
    expect(await allPages(book(3), 10, onPage)).toEqual({ data: [0, 1, 2], complete: true });
    expect(onPage.mock.results.map((result) => result.value)).toEqual([1, 2, 3]);
  });

  it('stops at the limit and says that there is more', async () => {
    expect(await allPages(book(3), 2)).toEqual({ data: [0, 1], complete: false });
    expect(await allPages(book(2), 2)).toEqual({ data: [0, 1], complete: true });
  });

  it('does not run forever when a list points at itself', async () => {
    const load = vi.fn(async () => ({ data: [1], next: 'same' }));
    expect((await allPages(load, 5)).complete).toBe(false);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('stops at the limit when a list goes round in a circle', async () => {
    const load = vi.fn(async (cursor: string | null) => ({ data: [1], next: cursor === 'a' ? 'b' : 'a' }));
    expect(await allPages(load, 5)).toEqual({ data: [1, 1, 1, 1, 1], complete: false });
  });
});
