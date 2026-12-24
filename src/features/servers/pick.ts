import type { Api } from '../../api/index.ts';
import type { Server } from '../../api/servers.ts';
import { currentUser } from '../../api/users.ts';
import type { Open } from '../../ui/eye.ts';

export type Prefer = 'ping' | 'fewest' | 'most';

/** Below this, a server is struggling and everyone in it feels it. */
export const SLOW_FPS = 30;

export function room(server: Server): number {
  return Math.max(0, server.maxPlayers - server.playing);
}

/** The eye next to a server: the more room, the wider it is open. */
export function openness(server: Server): Open {
  const free = room(server) / server.maxPlayers;
  return free >= 1 / 3 ? 2 : free >= 1 / 8 ? 1 : 0;
}

const isSlow = (server: Server) => server.fps !== null && server.fps < SLOW_FPS;

/** Lowest ping first, with struggling servers after all healthy ones. */
export function byPing(servers: readonly Server[]): Server[] {
  const ping = (server: Server) => server.ping ?? Number.MAX_SAFE_INTEGER;
  return [...servers].sort((a, b) => Number(isSlow(a)) - Number(isSlow(b)) || ping(a) - ping(b));
}

/**
 * The closest servers, best first. Only Roblox knows which ones that are, and it
 * only says so to someone who is signed in. For everyone else the list is empty.
 */
export async function nearest(api: Api, placeId: number, signal?: AbortSignal): Promise<Server[]> {
  const near = currentUser() ? await api.servers.nearest(placeId, signal).catch(() => []) : [];
  signal?.throwIfAborted();
  return near;
}

/** The server to send someone to, or null when there is none with room. */
export async function pickServer(api: Api, placeId: number, prefer: Prefer, signal?: AbortSignal): Promise<Server | null> {
  let servers = prefer === 'ping' ? await nearest(api, placeId, signal) : [];
  if (servers.length === 0) {
    const { data } = await api.servers.list(placeId, prefer === 'fewest' ? 'fewest' : 'most', null, signal);
    servers = prefer === 'ping' ? byPing(data) : data;
  }
  const open = servers.filter((server) => room(server) > 0);
  return open.find((server) => !isSlow(server)) ?? open[0] ?? null;
}
