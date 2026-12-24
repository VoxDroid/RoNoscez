import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERY, isOnline, look, note, type Seen, type Sighting, sighting } from '../../../src/core/online.ts';
import { createVault, type Vault } from '../../../src/core/vault.ts';
import { FakeStorage } from '../../support/chrome.ts';
import { FakeRoblox, fakeApi, status } from '../../support/roblox.ts';

const NOW = 1_800_000_000_000;
const NOBODY: Seen = { userId: null, at: 0, people: {} };
const ONLINE = 'friends /v1/users/7/friends/online';

let vault: Vault;
beforeEach(() => {
  vault = createVault(new FakeStorage().area);
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('note', () => {
  const ann = { id: 1, game: 'Tower', placeId: 5 };

  it('writes down who is there, and keeps when the others were', () => {
    const first = note(NOBODY, 7, [ann, { id: 2, game: null, placeId: null }], 100);
    const second = note(first, 7, [{ ...ann, game: 'Castle' }], 200);
    expect(second).toEqual({
      userId: 7,
      at: 200,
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
    expect(await vault.seen.get()).toEqual({ userId: 7, at: NOW, people: { '7:1': { at: NOW, game: 'Tower', placeId: 5 } } });
  });

  it.each([
    ['another tab just did', 7, NOW - EVERY + 20_000, 0],
    ['the last time is long enough ago', 7, NOW - EVERY + 5000, 1],
    ['it was for another account', 8, NOW, 1],
    ['the clock was set back', 7, NOW + 10 * EVERY, 1],
  ])('when %s', async (_, userId, at, calls) => {
    await vault.seen.set({ userId, at, people: {} });
    const { api: made, roblox } = api({ data: [] });
    await look(made, vault, 7);
    expect(roblox.to(ONLINE)).toHaveLength(calls);
  });

  it('changes nothing when Roblox does not answer', async () => {
    const { api: made } = api(status(500));
    await expect(look(made, vault, 7)).rejects.toMatchObject({ kind: 'server' });
    expect(await vault.seen.get()).toEqual(NOBODY);
  });
});
