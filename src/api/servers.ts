import type { Http } from '../core/http.ts';
import { bool, date, type Infer, id, num, obj, or, some, str } from '../core/schema.ts';
import { allPages, MINUTE, type PageOf, pageOf, url } from './shared.ts';

/** Roblox names the friends in a server, and nobody else. */
const friend = obj({ id: num, displayName: str, playerToken: str });

const server = obj({
  id: str,
  playing: or(num, 0),
  maxPlayers: num,
  ping: or(num, null),
  fps: or(num, null),
  friendCount: or(num, 0),
  /** Lead to the pictures of a few players, but not to who they are. Only with an account. */
  playerTokens: or(some(str), []),
  players: or(some(friend), []),
});

export type Server = Infer<typeof server>;

/** A private server of your own, as the list in your inventory has it. */
const privateServer = obj({
  id,
  universeId: id,
  rootPlaceId: id,
  universeName: str,
  serverName: str,
  expirationTime: date,
  status: str,
  /** Also true for some that have expired. */
  hasPurchaseSchedule: bool,
  renewalPrice: or(obj({ priceInRobux: num }), null),
});

export type PrivateServer = Infer<typeof privateServer>;

export function servers(http: Http) {
  return {
    /**
     * Public servers with the average ping of the people in them. Roblox can
     * order this list by player count only.
     */
    list(placeId: number, order: 'fewest' | 'most', cursor: string | null, signal?: AbortSignal): Promise<PageOf<Server>> {
      return http.get(
        url('games', `/v1/games/${placeId}/servers/Public`, {
          sortOrder: order === 'fewest' ? 'Asc' : 'Desc',
          excludeFullGames: true,
          limit: 100,
          cursor,
        }),
        pageOf(server),
        { ttl: 15_000, signal },
      );
    },

    /** All private servers of the person who is signed in, in the order in which their inventory shows them. */
    own: (userId: number, signal?: AbortSignal) =>
      allPages(async (pageToken) => {
        const address = url('apis', `/private-servers-api-v2/v2/users/${userId}/private-servers`, { pageSize: 100, pageToken });
        const shape = obj({ privateServers: some(privateServer), nextPageToken: or(str, '') });
        const page = await http.get(address, shape, { ttl: MINUTE, signal });
        return { data: page.privateServers, next: page.nextPageToken || null };
      }, 50),

    /** The servers that Roblox expects to be closest to this user. Needs an account. */
    async nearest(placeId: number, signal?: AbortSignal): Promise<Server[]> {
      const address = url('games', `/v2/games/${placeId}/servers/Public`, {
        orderBy: 'BestLatency',
        excludeFullGames: true,
        limit: 100,
      });
      return (await http.get(address, pageOf(server), { ttl: 15_000, signal })).data;
    },
  };
}
