import type { Http } from '../core/http.ts';
import { type Infer, num, obj, or, some, str } from '../core/schema.ts';
import { type PageOf, pageOf, url } from './shared.ts';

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
