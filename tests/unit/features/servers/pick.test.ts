import { describe, expect, it } from 'vitest';
import type { Server } from '../../../../src/api/servers.ts';
import { byPing, nearest, openness, pickServer, room, SLOW_FPS } from '../../../../src/features/servers/pick.ts';
import { signIn } from '../../../support/feature.ts';
import { FakeRoblox, fakeApi, status } from '../../../support/roblox.ts';

const LIST = 'games /v1/games/20/servers/Public';
const NEAR = 'games /v2/games/20/servers/Public';

const server = (id: string, extra: Partial<Server> = {}): Server => ({
  id,
  playing: 5,
  maxPlayers: 10,
  ping: 60,
  fps: 60,
  friendCount: 0,
  playerTokens: [],
  players: [],
  ...extra,
});

const ids = (servers: Server[]) => servers.map((entry) => entry.id);

function make(routes: Record<string, unknown>) {
  const roblox = new FakeRoblox(routes);
  return { roblox, api: fakeApi(roblox) };
}

describe('room', () => {
  it('counts the free places and never goes below zero', () => {
    expect(room(server('a', { playing: 3 }))).toBe(7);
    expect(room(server('a', { playing: 10 }))).toBe(0);
    expect(room(server('a', { playing: 12 }))).toBe(0);
  });
});

describe('openness', () => {
  it.each([
    [0, 12, 2],
    [8, 12, 2],
    [9, 12, 1],
    [21, 24, 1],
    [22, 24, 0],
    [24, 24, 0],
    [30, 24, 0],
  ])('with %i of %i players, the eye is at step %i', (playing, maxPlayers, open) => {
    expect(openness(server('a', { playing, maxPlayers }))).toBe(open);
  });
});

describe('byPing', () => {
  it('puts the lowest ping first, unknown pings last and slow servers after all', () => {
    const list = [
      server('unknown', { ping: null }),
      server('slow', { ping: 10, fps: SLOW_FPS - 0.1 }),
      server('far', { ping: 200 }),
      server('edge', { ping: 100, fps: SLOW_FPS }),
      server('near', { ping: 20, fps: null }),
      server('slower', { ping: 300, fps: 1 }),
    ];
    expect(ids(byPing(list))).toEqual(['near', 'edge', 'far', 'unknown', 'slow', 'slower']);
    expect(list[0]?.id).toBe('unknown');
  });
});

describe('nearest', () => {
  it('takes the order of Roblox for someone who is signed in', async () => {
    signIn();
    const { api, roblox } = make({ [NEAR]: { data: [server('b', { ping: 90 }), server('a', { ping: 10 })] } });
    expect(ids(await nearest(api, 20))).toEqual(['b', 'a']);
    expect(roblox.to(NEAR)[0]?.url.searchParams.get('orderBy')).toBe('BestLatency');
  });

  it('knows none when Roblox fails, and never asks without an account', async () => {
    const { api, roblox } = make({ [NEAR]: status(500) });
    expect(await nearest(api, 20)).toEqual([]);
    expect(roblox.calls).toHaveLength(0);
    signIn();
    expect(await nearest(api, 20)).toEqual([]);
    expect(roblox.to(NEAR).length).toBeGreaterThan(0);
  });

  it('stops when nobody waits any more', async () => {
    signIn();
    const controller = new AbortController();
    const { api } = make({
      [NEAR]: () => {
        controller.abort();
        return { data: [] };
      },
    });
    await expect(nearest(api, 20, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('pickServer', () => {
  it('takes the nearest server for someone who is signed in', async () => {
    signIn();
    const { api, roblox } = make({ [NEAR]: { data: [server('b', { ping: 90 }), server('a', { ping: 10 })] } });
    await expect(pickServer(api, 20, 'ping')).resolves.toMatchObject({ id: 'b' });
    expect(roblox.to(LIST)).toHaveLength(0);
  });

  it('goes by the lowest ping among the busiest when the nearest are not known', async () => {
    signIn();
    const { api, roblox } = make({ [NEAR]: { data: [] }, [LIST]: { data: [server('b', { ping: 90 }), server('a')] } });
    await expect(pickServer(api, 20, 'ping')).resolves.toMatchObject({ id: 'a' });
    expect(roblox.to(LIST)[0]?.url.searchParams.get('sortOrder')).toBe('Desc');
  });

  it('skips full servers and takes a healthy one before a slow one', async () => {
    const { api } = make({
      [LIST]: { data: [server('full', { playing: 10, ping: 1 }), server('slow', { fps: 5, ping: 2 }), server('good')] },
    });
    await expect(pickServer(api, 20, 'ping')).resolves.toMatchObject({ id: 'good' });
    await expect(pickServer(api, 20, 'most')).resolves.toMatchObject({ id: 'good' });
  });

  it('takes a slow server when every open one is slow', async () => {
    const { api } = make({ [LIST]: { data: [server('full', { playing: 10 }), server('slow', { fps: 5 })] } });
    await expect(pickServer(api, 20, 'fewest')).resolves.toMatchObject({ id: 'slow' });
  });

  it.each([
    ['none', []],
    ['only full ones', [server('full', { playing: 10 })]],
  ])('finds nothing among %s', async (_, data) => {
    const { api } = make({ [LIST]: { data } });
    await expect(pickServer(api, 20, 'ping')).resolves.toBeNull();
  });

  it.each([
    ['fewest', 'Asc'],
    ['most', 'Desc'],
  ] as const)('asks for %s players first', async (prefer, order) => {
    const { api, roblox } = make({ [LIST]: { data: [server('a'), server('b', { ping: 1 })] } });
    await expect(pickServer(api, 20, prefer)).resolves.toMatchObject({ id: 'a' });
    expect(roblox.to(LIST)[0]?.url.searchParams.get('sortOrder')).toBe(order);
    expect(roblox.to(LIST)[0]?.url.searchParams.get('excludeFullGames')).toBe('true');
  });
});
