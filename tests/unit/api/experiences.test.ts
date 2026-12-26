import { describe, expect, it, vi } from 'vitest';
import { status } from '../../support/roblox.ts';
import { gone, ISO, MINUTE, setup, TIME } from './harness.ts';

const GAMES = 'games /v1/games';
const PLAYED = 'apis /search-landing-page-api/v1';
const EVENTS = 'apis /virtual-events/v2/universes/5/experience-events';

const details = (playing: number) => ({
  id: 5,
  rootPlaceId: 50,
  name: 'Five',
  creator: { id: 1, name: 'C', type: 'User' },
  visits: 9,
  maxPlayers: 10,
  created: ISO,
  updated: ISO,
  playing,
});

describe('an experience as it is now', () => {
  it('asks again every time, unlike the usual lookup', async () => {
    let playing = 1;
    const { api, roblox } = setup({ [GAMES]: () => ({ data: [details(playing++)] }) });
    expect((await api.experiences.live(5))?.playing).toBe(1);
    expect((await api.experiences.live(5))?.playing).toBe(2);
    expect(roblox.calls.map((call) => call.url.searchParams.get('universeIds'))).toEqual(['5', '5']);
  });

  it('is null when Roblox has nothing about it', async () => {
    const { api } = setup({ [GAMES]: { data: [] } });
    expect(await api.experiences.live(5)).toBeNull();
  });

  it('has null for a number that Roblox does not give, and not nothing at all', async () => {
    const { api } = setup({ [GAMES]: { data: [{ id: 5, visits: 7, favoritedCount: null }] } });
    expect(await api.experiences.live(5)).toEqual({ playing: null, visits: 7, favoritedCount: null });
  });

  it('fails when Roblox does, and asks nothing for somebody who has left', async () => {
    const { api, roblox } = setup({ [GAMES]: status(500) });
    await expect(api.experiences.live(5)).rejects.toMatchObject({ kind: 'server' });
    const before = roblox.calls.length;
    await expect(api.experiences.live(5, gone())).rejects.toBeDefined();
    expect(roblox.calls).toHaveLength(before);
  });
});

describe('what was played of late', () => {
  const recent = (id: number) => ({ universeId: id, rootPlaceId: id * 10, name: `G${id}` });

  it('is the row of that name, in its order, without odd entries', async () => {
    const { api, roblox } = setup({
      [PLAYED]: {
        sorts: [
          { sortId: 'Favorites', games: [recent(9)] },
          { sortId: 'RecentlyVisited', games: [recent(2), { universeId: 'x' }, recent(1)] },
        ],
      },
    });
    expect(await api.experiences.played()).toEqual([
      { universeId: 2, placeId: 20, name: 'G2' },
      { universeId: 1, placeId: 10, name: 'G1' },
    ]);
    expect(roblox.calls[0]?.url.searchParams.get('sessionId')).toBe('00000000-0000-4000-8000-000000000000');
  });

  it.each([
    ['there is no such row', { sorts: [{ sortId: 'Favorites', games: [recent(9)] }] }],
    ['the row has nothing in it', { sorts: [{ sortId: 'RecentlyVisited' }] }],
    ['there are no rows', { sorts: [] }],
  ])('is nothing when %s', async (_, answer) => {
    const { api } = setup({ [PLAYED]: answer });
    expect(await api.experiences.played()).toEqual([]);
  });

  it('is kept for a minute', async () => {
    const { api, roblox, wait } = setup({ [PLAYED]: { sorts: [] } });
    await api.experiences.played();
    wait(MINUTE - 1);
    await api.experiences.played();
    expect(roblox.calls).toHaveLength(1);
    wait(1);
    await api.experiences.played();
    expect(roblox.calls).toHaveLength(2);
  });

  it('fails when Roblox refuses', async () => {
    const { api } = setup({ [PLAYED]: status(401) });
    await expect(api.experiences.played()).rejects.toMatchObject({ kind: 'signedOut' });
  });
});

describe('events', () => {
  const at = (day: number) => `2026-02-${String(day).padStart(2, '0')}T10:00:00Z`;
  const event = (id: string, start: number, end: number, extra: Record<string, unknown> = {}) => ({
    id,
    title: `Title ${id}`,
    eventTime: { startUtc: at(start), endUtc: at(end) },
    ...extra,
  });
  const some = {
    data: [event('b', 3, 9), event('a', 1, 4, { displayTitle: 'Shown' }), { id: 'broken' }, event('c', 2, 12)],
  };

  it.each([
    ['ahead' as const, 'endsAfter', ['a', 'c', 'b']],
    ['over' as const, 'endsBefore', ['c', 'b', 'a']],
  ])('lists those that are %s, asking about now to the minute', async (which, parameter, order) => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-02-05T12:34:56.789Z'));
    const { api, roblox } = setup({ [EVENTS]: some });
    expect((await api.experiences.events(5, which)).map((entry) => entry.id)).toEqual(order);
    expect(Object.fromEntries(roblox.calls[0]?.url.searchParams ?? [])).toEqual({
      limit: '25',
      [parameter]: '2026-02-05T12:34:00.000Z',
    });
  });

  it('uses the title that is meant to be shown, and reads the times', async () => {
    const { api } = setup({
      [EVENTS]: {
        data: [
          { id: 'x', title: 'Inner', displayTitle: 'Outer', eventTime: { startUtc: ISO, endUtc: ISO } },
          { id: 'y', title: 'Only', displayTitle: '', eventTime: { startUtc: ISO, endUtc: ISO } },
        ],
      },
    });
    expect(await api.experiences.events(5, 'ahead')).toEqual([
      { id: 'x', title: 'Outer', start: TIME, end: TIME },
      { id: 'y', title: 'Only', start: TIME, end: TIME },
    ]);
  });

  it('answers from memory when asked again within the minute', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-02-05T12:34:01Z'));
    const { api, roblox } = setup({ [EVENTS]: { data: [] } });
    expect(await api.experiences.events(5, 'ahead')).toEqual([]);
    clock.mockReturnValue(Date.parse('2026-02-05T12:34:59Z'));
    await api.experiences.events(5, 'ahead');
    expect(roblox.calls).toHaveLength(1);
    clock.mockReturnValue(Date.parse('2026-02-05T12:35:00Z'));
    await api.experiences.events(5, 'ahead');
    expect(roblox.calls).toHaveLength(2);
  });

  it('fails when Roblox does', async () => {
    const { api } = setup({ [EVENTS]: status(403) });
    await expect(api.experiences.events(5, 'over')).rejects.toMatchObject({ kind: 'forbidden' });
  });
});
