import { Batch } from '../core/batch.ts';
import type { Http } from '../core/http.ts';
import { bool, date, type Infer, id, maybe, num, obj, oneOf, or, some, str } from '../core/schema.ts';
import { allPages, HOUR, MINUTE, pageOf, SESSION, url } from './shared.ts';

const experience = obj({
  id,
  rootPlaceId: id,
  name: str,
  creator: obj({ id: num, name: str, type: oneOf('User', 'Group') }),
  playing: or(num, 0),
  visits: num,
  maxPlayers: num,
  created: date,
  updated: date,
  genre_l1: or(str, ''),
  genre_l2: or(str, ''),
  favoritedCount: or(num, 0),
});

const live = obj({ playing: maybe(num), visits: maybe(num), favoritedCount: maybe(num) });

const votes = obj({ id, upVotes: num, downVotes: num });

const place = obj({ id, name: str, isRootPlace: or(bool, false), created: date, updated: date });

const pass = obj({
  id,
  displayName: str,
  price: maybe(num),
  isForSale: bool,
  isOwned: or(bool, false),
  created: date,
});

const badge = obj({
  id,
  displayName: str,
  displayDescription: or(str, ''),
  enabled: bool,
  created: date,
  statistics: obj({ pastDayAwardedCount: num, awardedCount: num, winRatePercentage: num }),
  /** The experience that it is from. Lists of the badges of one do not repeat it. */
  awardingUniverse: or(obj({ id, name: str, rootPlaceId: id }), null),
});

const event = obj({ id: str, title: str, displayTitle: or(str, ''), eventTime: obj({ startUtc: date, endUtc: date }) });
const recent = obj({ universeId: id, rootPlaceId: id, name: str });

/** Something that happens in an experience at a time that its makers set. */
export interface Happening {
  id: string;
  title: string;
  start: number;
  end: number;
}

const product = obj({ ProductId: id, DisplayName: str, PriceInRobux: maybe(num), IsForSale: bool });

export interface Product {
  id: number;
  name: string;
  price: number;
}

export type Experience = Infer<typeof experience>;
export type Live = Infer<typeof live>;
export type Votes = Infer<typeof votes>;
export type Place = Infer<typeof place>;
export type Pass = Infer<typeof pass>;
export type Badge = Infer<typeof badge>;

export function experiences(http: Http) {
  const details = new Batch<number, Experience>(
    async (ids) => {
      const { data } = await http.get(
        url('games', '/v1/games', { universeIds: ids.join(',') }),
        obj({ data: some(experience) }),
        {
          ttl: MINUTE,
        },
      );
      return new Map(data.map((entry) => [entry.id, entry]));
    },
    50,
    MINUTE,
  );

  const ratings = new Batch<number, Votes>(
    async (ids) => {
      const { data } = await http.get(
        url('games', '/v1/games/votes', { universeIds: ids.join(',') }),
        obj({ data: some(votes) }),
        {
          ttl: MINUTE,
        },
      );
      return new Map(data.map((entry) => [entry.id, entry]));
    },
    50,
    MINUTE,
  );

  return {
    /** The experience that a place belongs to, or null if there is none. */
    async ofPlace(placeId: number, signal?: AbortSignal): Promise<number | null> {
      const address = url('apis', `/universes/v1/places/${placeId}/universe`);
      return (await http.get(address, obj({ universeId: maybe(id) }), { ttl: HOUR, signal })).universeId;
    },

    get: (universeId: number) => details.get(universeId),

    /** The numbers that change all the time, as they are at this moment. Null for one that Roblox does not give. */
    async live(universeId: number, signal?: AbortSignal): Promise<Live | null> {
      const address = url('games', '/v1/games', { universeIds: universeId });
      return (await http.get(address, obj({ data: some(live) }), { ttl: 0, signal })).data[0] ?? null;
    },

    /** What this account played of late, the last one first. Roblox does not say when that was. */
    async played(signal?: AbortSignal): Promise<{ universeId: number; placeId: number; name: string }[]> {
      const shape = obj({ sorts: some(obj({ sortId: str, games: or(some(recent), []) })) });
      const address = url('apis', '/search-landing-page-api/v1', { sessionId: SESSION });
      const { sorts } = await http.get(address, shape, { ttl: MINUTE, signal });
      const games = sorts.find((sort) => sort.sortId === 'RecentlyVisited')?.games ?? [];
      return games.map(({ universeId, rootPlaceId, name }) => ({ universeId, placeId: rootPlaceId, name }));
    },

    /** The places where the experiences of a creator start, the newest first, up to `pages` times fifty. */
    async madeBy(
      { id: maker, type }: { id: number; type: 'User' | 'Group' },
      pages = 10,
      signal?: AbortSignal,
    ): Promise<number[]> {
      const path = type === 'Group' ? `/v2/groups/${maker}/gamesV2` : `/v2/users/${maker}/games`;
      const work = pageOf(obj({ rootPlace: obj({ id }) }));
      const { data } = await allPages((cursor) => {
        const address = url('games', path, { accessFilter: 2, limit: 50, sortOrder: 'Desc', cursor });
        return http.get(address, work, { ttl: HOUR, signal });
      }, pages);
      return data.map(({ rootPlace }) => rootPlace.id);
    },

    /** Up to 25 events: those that are over, the latest first, or those that are not, the next first. */
    async events(universeId: number, which: 'over' | 'ahead', signal?: AbortSignal): Promise<Happening[]> {
      // To the minute, so that asking again soon is answered from memory.
      const now = new Date(Math.floor(Date.now() / MINUTE) * MINUTE).toISOString();
      const query = { limit: 25, [which === 'over' ? 'endsBefore' : 'endsAfter']: now };
      const address = url('apis', `/virtual-events/v2/universes/${universeId}/experience-events`, query);
      const { data } = await http.get(address, pageOf(event), { ttl: 5 * MINUTE, signal });
      return data
        .map(({ id, title, displayTitle, eventTime }) => ({
          id,
          title: displayTitle || title,
          start: eventTime.startUtc,
          end: eventTime.endUtc,
        }))
        .sort((a, b) => (which === 'over' ? b.end - a.end : a.start - b.start));
    },
    votes: (universeId: number) => ratings.get(universeId),

    places: (universeId: number, signal?: AbortSignal) =>
      allPages(
        (cursor) =>
          http.get(
            url('develop', `/v2/universes/${universeId}/places`, { limit: 100, sortOrder: 'Asc', cursor }),
            pageOf(place),
            {
              ttl: 10 * MINUTE,
              signal,
            },
          ),
        5,
      ),

    badges: (universeId: number, signal?: AbortSignal) =>
      allPages(
        (cursor) =>
          http.get(url('badges', `/v1/universes/${universeId}/badges`, { limit: 100, sortOrder: 'Asc', cursor }), pageOf(badge), {
            ttl: 10 * MINUTE,
            signal,
          }),
        20,
      ),

    badge: (badgeId: number, signal?: AbortSignal) =>
      http.get(url('badges', `/v1/badges/${badgeId}`), badge, { ttl: MINUTE, signal }),

    /** What an experience sells inside the game, as far as it is for sale. */
    async products(universeId: number, signal?: AbortSignal): Promise<{ data: Product[]; complete: boolean }> {
      const shape = obj({ developerProducts: some(product), nextPageCursor: maybe(str) });
      const { data, complete } = await allPages(async (cursor) => {
        const address = url('apis', `/developer-products/v2/universes/${universeId}/developerproducts`, { limit: 100, cursor });
        const page = await http.get(address, shape, { ttl: 5 * MINUTE, signal });
        return { data: page.developerProducts, next: page.nextPageCursor || null };
      }, 10);
      const sold = data.flatMap(({ ProductId, DisplayName, PriceInRobux, IsForSale }) =>
        IsForSale && PriceInRobux ? [{ id: ProductId, name: DisplayName, price: PriceInRobux }] : [],
      );
      return { data: sold, complete };
    },

    /** When a user won each badge. Badges that are missing were not won. */
    async badgeDates(userId: number, badgeIds: number[], signal?: AbortSignal): Promise<Map<number, number>> {
      const found = new Map<number, number>();
      const shape = obj({ data: some(obj({ badgeId: id, awardedDate: date })) });
      for (let start = 0; start < badgeIds.length; start += 100) {
        const group = badgeIds.slice(start, start + 100).join(',');
        const address = url('badges', `/v1/users/${userId}/badges/awarded-dates`, { badgeIds: group });
        for (const entry of (await http.get(address, shape, { ttl: 5 * MINUTE, signal })).data) {
          found.set(entry.badgeId, entry.awardedDate);
        }
      }
      return found;
    },

    passes(universeId: number, signal?: AbortSignal): Promise<{ data: Pass[]; complete: boolean }> {
      const shape = obj({ gamePasses: some(pass), nextPageToken: maybe(str) });
      return allPages(async (pageToken) => {
        const address = url('apis', `/game-passes/v1/universes/${universeId}/game-passes`, {
          passView: 'Full',
          pageSize: 100,
          pageToken,
        });
        const page = await http.get(address, shape, { ttl: 5 * MINUTE, signal });
        return { data: page.gamePasses, next: page.nextPageToken || null };
      }, 20);
    },
  };
}
