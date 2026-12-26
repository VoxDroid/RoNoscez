import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERY, isOnline, look, note, noteMore, type Seen, type Sighting, sighting } from '../../../src/core/online.ts';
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

  it('looks once more at those who were just there and are missing in the answer', async () => {
    const since = (minutes: number) => ({ at: NOW - minutes * 60_000, game: null, placeId: null });
    const people = { '7:1': since(4), '7:2': since(30), '7:3': since(90), '8:4': since(4), '7:5': since(4) };
    await vault.seen.set({ userId: 7, at: 0, asked: 0, people });
    const person = (userId: number, userPresenceType: number, rootPlaceId: number | null) => ({
      userId,
      userPresenceType,
      rootPlaceId,
      lastLocation: rootPlaceId ? 'Tower' : 'Website',
    });
    const roblox = new FakeRoblox({
      [ONLINE]: { data: [{ id: 5, userPresence: null }] },
      'presence /v1/presence/users': { userPresences: [person(1, 2, 5), person(2, 0, null)] },
    });
    await look(fakeApi(roblox), vault, 7);
    expect(roblox.to('presence /v1/presence/users').map(({ body }) => body)).toEqual([{ userIds: [1, 2] }]);
    const { people: now } = await vault.seen.get();
    expect(now['7:1']).toEqual({ at: NOW, game: 'Tower', placeId: 5 });
    expect(now['7:2']).toEqual(since(30));
    expect(now['7:5']?.at).toBe(NOW);
  });

  it('makes do with the list when nobody can say more', async () => {
    const people = { '7:1': { at: NOW - 1000, game: null, placeId: null } };
    await vault.seen.set({ userId: 7, at: 0, asked: 0, people });
    const { api: made } = api({ data: [] });
    // As in the background, where only one service may be asked.
    await look({ users: { online: made.users.online } }, vault, 7);
    expect((await vault.seen.get()).people).toEqual(people);
    await vault.seen.update((seen) => ({ ...seen, asked: 0 }));
    await look(fakeApi(new FakeRoblox({ [ONLINE]: { data: [] }, 'presence /v1/presence/users': status(400) })), vault, 7);
    expect((await vault.seen.get()).people).toEqual(people);
  });

  it('adds who else is there to the last look, but not to one for another account', () => {
    const seen: Seen = { userId: 7, at: NOW - 30_000, asked: NOW, people: {} };
    const ann = { id: 1, game: 'Tower', placeId: 5 };
    const added = noteMore(seen, 7, [ann]);
    expect(added).toEqual({ ...seen, people: { '7:1': { at: seen.at, game: 'Tower', placeId: 5 } } });
    expect(isOnline(added, sighting(added, 7, 1) as Sighting, NOW)).toBe(true);
    expect(noteMore(seen, 8, [ann])).toBe(seen);
  });

  it.each([
    ['none has worked yet', 0],
    ['it is hours old', NOW - 5 * 3_600_000],
  ])('takes down somebody who is there as seen now, and not at the time of the last look, when %s', (_, at) => {
    const seen: Seen = { userId: 7, at, asked: NOW, people: {} };
    const added = noteMore(seen, 7, [{ id: 1, game: 'Tower', placeId: 5 }]);
    expect(added).toEqual({ ...seen, people: { '7:1': { at: NOW, game: 'Tower', placeId: 5 } } });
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
