import type { Http } from '../core/http.ts';
import { arr, bool, date, type Infer, id, num, obj, or, record, some, str } from '../core/schema.ts';
import { allPages, MINUTE, pageOf, url } from './shared.ts';

const user = obj({ id, name: str, displayName: str, created: date, isBanned: or(bool, false) });

const collectible = obj({
  userAssetId: num,
  serialNumber: or(num, null),
  assetId: id,
  name: str,
  recentAveragePrice: or(num, 0),
  isOnHold: or(bool, false),
});

const worn = obj({ id, name: str, assetType: obj({ name: str }) });

export type User = Infer<typeof user>;
export type Collectible = Infer<typeof collectible>;
export type Worn = Infer<typeof worn>;

/**
 * The person who is signed in, from the tag that Roblox puts in the head of
 * every page. Features start before that is read, so ask only once there is a body.
 */
export function currentUser(): number | null {
  const value = Number(document.querySelector('meta[name="user-data"]')?.getAttribute('data-userid'));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function users(http: Http) {
  return {
    get: (userId: number, signal?: AbortSignal) =>
      http.get(url('users', `/v1/users/${userId}`), user, { ttl: 10 * MINUTE, signal }),

    /** Limited items. Fails with "forbidden" when the inventory is private. */
    collectibles: (userId: number, signal?: AbortSignal) =>
      allPages(
        (cursor) =>
          http.get(
            url('inventory', `/v1/users/${userId}/assets/collectibles`, { limit: 100, sortOrder: 'Asc', cursor }),
            pageOf(collectible),
            { ttl: 5 * MINUTE, signal },
          ),
        50,
      ),

    async wearing(userId: number, signal?: AbortSignal): Promise<Worn[]> {
      const shape = obj({ assets: some(worn) });
      return (await http.get(url('avatar', `/v2/avatar/users/${userId}/avatar`), shape, { ttl: 5 * MINUTE, signal })).assets;
    },

    /** The ids of everyone on a friends list. */
    async friends(userId: number, signal?: AbortSignal): Promise<number[]> {
      const shape = obj({ PageItems: arr(obj({ id })), NextCursor: or(str, null) });
      const list = await allPages(async (cursor) => {
        const address = url('friends', `/v1/users/${userId}/friends/find`, { limit: 50, cursor });
        const page = await http.get(address, shape, { ttl: MINUTE, signal });
        return { data: page.PageItems, next: page.NextCursor || null };
      }, 30);
      return list.data.map((friend) => friend.id);
    },

    /** Friends that the person who is signed in shares with somebody. */
    async mutual(userId: number, signal?: AbortSignal): Promise<{ id: number; name: string; displayName: string }[]> {
      const person = obj({ username: str, displayName: str });
      const insight = obj({ mutualFriendInsight: obj({ mutualFriends: record(or(person, null)) }) });
      const shape = obj({ userInsights: some(obj({ profileInsights: some(insight) })) });
      const body = { userIds: [userId], rankingStrategy: 'tc_info_boost' };
      const { userInsights } = await http.post(url('apis', '/profile-insights-api/v1/multiProfileInsights'), body, shape, {
        signal,
      });
      return userInsights
        .flatMap((user) => user.profileInsights)
        .flatMap((entry) => Object.entries(entry.mutualFriendInsight.mutualFriends))
        .flatMap(([key, friend]) => (friend ? [{ id: Number(key), name: friend.username, displayName: friend.displayName }] : []))
        .filter((friend) => Number.isSafeInteger(friend.id) && friend.id > 0);
    },

    /** Minutes that this person played each experience in the last seven days, as Roblox counts them. */
    async week(signal?: AbortSignal): Promise<Map<number, number>> {
      const shape = obj({ universeWeeklyScreentimes: some(obj({ universeId: id, weeklyMinutes: num })) });
      const address = url('apis', '/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe');
      const { universeWeeklyScreentimes } = await http.get(address, shape, { ttl: 5 * MINUTE, signal });
      return new Map(universeWeeklyScreentimes.map((entry) => [entry.universeId, entry.weeklyMinutes]));
    },

    async names(userIds: number[], signal?: AbortSignal): Promise<Map<number, string>> {
      const found = new Map<number, string>();
      const shape = obj({ data: some(obj({ id, name: str })) });
      for (let start = 0; start < userIds.length; start += 100) {
        const body = { userIds: userIds.slice(start, start + 100), excludeBannedUsers: false };
        for (const entry of (await http.post(url('users', '/v1/users'), body, shape, { signal })).data) {
          found.set(entry.id, entry.name);
        }
      }
      return found;
    },
  };
}
