import type { Api } from '../../api/index.ts';
import type { Server } from '../../api/servers.ts';
import { currentUser } from '../../api/users.ts';

export type Prefer = 'ping' | 'fewest' | 'most';

/** Below this, a server is struggling and everyone in it feels it. */
export const SLOW_FPS = 30;

export function room(server: Server): number {
  return Math.max(0, server.maxPlayers - server.playing);
}

const isSlow = (server: Server) => server.fps !== null && server.fps < SLOW_FPS;

/** Lowest ping first, with struggling servers after all healthy ones. */
export function byPing(servers: readonly Server[]): Server[] {
  const ping = (server: Server) => server.ping ?? Number.MAX_SAFE_INTEGER;
  return [...servers].sort((a, b) => Number(isSlow(a)) - Number(isSlow(b)) || ping(a) - ping(b));
}

/**
 * Servers with a good connection, best first.
 *
 * For someone who is signed in, Roblox itself knows which servers are close.
 * For everyone else the average ping of the players is the best there is.
 */
export async function wellConnected(api: Api, placeId: number, signal?: AbortSignal): Promise<Server[]> {
  if (currentUser()) {
    const near = await api.servers.nearest(placeId, signal).catch(() => []);
    if (near.length > 0) return near;
  }
  signal?.throwIfAborted();
  return byPing((await api.servers.list(placeId, 'most', null, signal)).data);
}

/** The server to send someone to, or null when there is none with room. */
export async function pickServer(api: Api, placeId: number, prefer: Prefer, signal?: AbortSignal): Promise<Server | null> {
  const servers =
    prefer === 'ping' ? await wellConnected(api, placeId, signal) : (await api.servers.list(placeId, prefer, null, signal)).data;
  const open = servers.filter((server) => room(server) > 0);
  return open.find((server) => !isSlow(server)) ?? open[0] ?? null;
}
