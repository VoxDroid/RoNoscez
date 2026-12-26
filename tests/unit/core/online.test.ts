import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERY, isOnline, look, note, type Seen, type Sighting, sighting } from '../../../src/core/online.ts';
import { createVault, type Vault } from '../../../src/core/vault.ts';
import { FakeStorage } from '../../support/chrome.ts';
import { FakeRoblox, fakeApi, status } from '../../support/roblox.ts';

const NOW = 1_700_000_000_000;
const NOBODY: Seen = { userId: null, at: 0, asked: 0, people: {} };
const ONLINE = 'friends /v1/users/7/friends/online';

let vault: Vault;
beforeEach(() => {
  vault = createVault(new FakeStorage().area);
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

/** The locks of a browser, which happy-dom does not have. */
const locks = () => {
  let tail: Promise<unknown> = Promise.resolve();
  return { request: (_: string, __: unknown, work: () => Promise<unknown>) => (tail = tail.then(work)) };
};

describe('note', () => {
  const ann = { id: 1, game: 'Tower', placeId: 5 };

  it('writes down who is there, and keeps when the others were', () => {
    const first = note(NOBODY, 7, [ann, { id: 2, game: null, placeId: null }], 100);
    const second = note(first, 7, [{ ...ann, game: 'Castle' }], 200);
    expect(second).toEqual({
      userId: 7,
      at: 200,
      asked: 0,
      people: { '7:1': { at: 200, game: 'Castle', placeId: 5 }, '7:2': { at: 100, game: null, placeId: null } },
    });
    expect(first.at).toBe(100);
  });

  it('keeps accounts in the same browser apart', () => {
    const seen = note(note(NOBODY, 7, [ann], 100), 8, [], 200);
    expect(sighting(seen, 7, 1)?.at).toBe(100);
    expect(sighting(seen, 8, 1)).toBeUndefined();
  });

  it('forgets the longest ago when there are too many', () => {
    const crowd = Array.from({ length: 3000 }, (_, index) => ({ id: index + 10, game: null, placeId: null }));
    const seen = note(note(NOBODY, 7, [ann], 100), 7, crowd, 200);
    expect(Object.keys(seen.people)).toHaveLength(3000);
    expect(sighting(seen, 7, 1)).toBeUndefined();
  });
});

describe('isOnline', () => {
  const seen = note(NOBODY, 7, [{ id: 1, game: null, placeId: null }], NOW);
  const person = sighting(seen, 7, 1) as Sighting;

  it('is true only for the last look, and only for a while', () => {
    expect(isOnline(seen, person, NOW)).toBe(true);
    expect(isOnline(seen, person, NOW + 2 * EVERY)).toBe(false);
    expect(isOnline(note(seen, 7, [], NOW + 1), person, NOW + 1)).toBe(false);
  });
});

describe('look', () => {
  const api = (answer: unknown) => {
    const roblox = new FakeRoblox({ [ONLINE]: answer });
    return { roblox, api: fakeApi(roblox) };
  };

  it('asks Roblox and saves the answer', async () => {
    const { api: made } = api({ data: [{ id: 1, userPresence: { lastLocation: 'Tower', rootPlaceId: 5 } }] });
    await look(made, vault, 7);
    expect(await vault.seen.get()).toEqual({
      userId: 7,
      at: NOW,
      asked: NOW,
      people: { '7:1': { at: NOW, game: 'Tower', placeId: 5 } },
    });
  });

  it.each([
    ['another tab just did', 7, NOW - EVERY + 20_000, 0],
    ['the last time is long enough ago', 7, NOW - EVERY + 5000, 1],
    ['it was for another account', 8, NOW, 1],
    ['the clock was set back', 7, NOW + 10 * EVERY, 1],
  ])('when %s', async (_, userId, asked, calls) => {
    await vault.seen.set({ userId, at: 0, asked, people: {} });
    const { api: made, roblox } = api({ data: [] });
    await look(made, vault, 7);
    expect(roblox.to(ONLINE)).toHaveLength(calls);
  });

  it('asks again sooner when the last answer is no longer good enough', async () => {
    await vault.seen.set({ userId: 7, at: 0, asked: NOW - 20_000, people: {} });
    const { api: made, roblox } = api({ data: [] });
    await look(made, vault, 7);
    expect(roblox.calls).toEqual([]);
    await look(made, vault, 7, undefined, 20_000);
    expect(roblox.to(ONLINE)).toHaveLength(1);
  });

  it('asks once for many tabs that start together', async () => {
    vi.stubGlobal('navigator', { language: 'en', locks: locks() });
    const { area } = new FakeStorage();
    const { api: made, roblox } = api({ data: [] });
    await Promise.all(Array.from({ length: 20 }, () => look(made, createVault(area), 7)));
    expect(roblox.to(ONLINE)).toHaveLength(1);
  });

  it('does not ask in a private window, where the answer could not be kept', async () => {
    const { api: made, roblox } = api({ data: [] });
    await look(made, createVault(new FakeStorage().area, { incognito: true }), 7);
    expect(roblox.calls).toEqual([]);
  });

  it('waits for its next turn after an error too', async () => {
    const { api: made, roblox } = api(status(500));
    await expect(look(made, vault, 7)).rejects.toMatchObject({ kind: 'server' });
    const calls = roblox.calls.length;
    await look(made, vault, 7);
    expect(roblox.calls).toHaveLength(calls);
    expect(await vault.seen.get()).toEqual({ ...NOBODY, userId: 7, asked: NOW });
  });
});

it('keeps times from the future while there is room, because the clock may only be wrong today', async () => {
  const later = { at: NOW * 2, game: null, placeId: null };
  await vault.seen.set({ ...NOBODY, people: { '7:1': later } });
  expect(sighting(await vault.seen.get(), 7, 1)).toEqual(later);
});

describe('a file that was made up', () => {
  it('cannot fill the list with times from the future', async () => {
    const people = Object.fromEntries(Array.from({ length: 5000 }, (_, index) => [`7:${index + 1}`, { at: NOW - index }]));
    await vault.seen.set({ ...NOBODY, people: { ...people, '7:9999': { at: NOW * 2, game: null, placeId: null } } } as Seen);
    const saved = await vault.seen.get();
    expect(Object.keys(saved.people)).toHaveLength(3000);
    expect(sighting(saved, 7, 1)?.at).toBe(NOW);
    expect(sighting(saved, 7, 9999)).toBeUndefined();
  });
});
