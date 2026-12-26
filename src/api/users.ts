import { Batch } from '../core/batch.ts';
import type { Http } from '../core/http.ts';
import type { Present } from '../core/online.ts';
import { arr, bool, date, type Infer, id, map, num, obj, oneOf, or, record, some, str } from '../core/schema.ts';
import type { ItemType } from './items.ts';
import { allPages, HOUR, MINUTE, type PageOf, pageOf, url } from './shared.ts';

const user = obj({ id, name: str, displayName: str, created: date, isBanned: or(bool, false) });

/** Where somebody is, with everything that Roblox's own page wants to know about it. 0 is offline, 1 on the website, 2 playing, 3 in Studio. */
const presence = obj({
  userId: id,
  userPresenceType: num,
  lastLocation: or(str, ''),
  placeId: or(id, null),
  rootPlaceId: or(id, null),
  gameId: or(str, null),
  universeId: or(id, null),
});
export type Presence = Infer<typeof presence>;

const collectible = obj({
  userAssetId: num,
  serialNumber: or(num, null),
  assetId: id,
  name: str,
  recentAveragePrice: or(num, 0),
  isOnHold: or(bool, false),
});

const worn = obj({ id, name: str, assetType: obj({ name: str }) });

/** The ways in which a request can come to you that need a word of their own. */
const ORIGINS = ['UserProfile', 'PlayerSearch', 'FriendRecommendations', 'UserCommunities'] as const;
export type Origin = (typeof ORIGINS)[number];

const request = obj({
  id,
  friendRequest: obj({ sentAt: date, originSourceType: or(oneOf(...ORIGINS), null), sourceUniverseId: or(id, null) }),
  mutualFriendsList: or(some(str), []),
});

/** A friend request that you have not answered. Roblox leaves the names out of it. */
export interface FriendRequest {
  id: number;
  sent: number;
  origin: Origin | null;
  /** The experience in which it was sent. */
  universe: number | null;
  mutual: number;
}

export interface Person {
  id: number;
  name: string;
  displayName: string;
}

export type User = Infer<typeof user>;
export type Collectible = Infer<typeof collectible>;
export type Worn = Infer<typeof worn>;

/**
 * The person who is signed in. Roblox puts that into a tag in the head of every
 * page, or, on pages that it has rebuilt, on the page itself. Features start
 * before the head is read, so ask only once there is a body.
 */
export function currentUser(): number | null {
  const link = () => document.querySelector<HTMLAnchorElement>('#header .age-bracket-label a[href*="/users/"]')?.pathname;
  const tag = document.querySelector('meta[name="user-data"]');
  const named = () => document.documentElement.dataset['user'] ?? /^\/users\/(\d+)\/profile/.exec(link() ?? '')?.[1];
  const value = Number(tag ? tag.getAttribute('data-userid') : named());
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

const membership = obj({
  group: obj({ id, name: str, memberCount: or(num, 0), owner: or(obj({ userId: id }), null) }),
  role: obj({ name: str, rank: or(num, 0) }),
});
/** Above every rank that a community can give. */
const OWNER = 256;
const owned = obj({ assetId: id, assetName: str, created: date });

export interface Membership {
  id: number;
  name: string;
  memberCount: number;
  role: string;
  rank: number;
}

/** One kind of thing in an inventory. */
export interface Shelf {
  id: number;
  /** What it belongs to, such as "Accessories". */
  group: string;
  name: string;
  /** Heads and bodies are sold as bundles, and Roblox has another list for those. */
  type: ItemType;
}

/** A thing in an inventory. */
export interface Owned extends Omit<Infer<typeof owned>, 'created'> {
  type: ItemType;
  /** Since when, which Roblox does not say about bundles. */
  created: number | null;
}

/** Places, badges and passes have lists of their own on Roblox. */
const ELSEWHERE = new Set([9, 21, 34]);

/** What Roblox tells about somebody. It does not always say everything. */
export interface Insight {
  created: number | null;
  friendsSince: number | null;
  mutual: Person[];
}

const time = map(obj({ seconds: num }), ({ seconds }) => seconds * 1000);
const insightEntry = obj({
  accountCreationDateInsight: or(obj({ accountCreatedDateTime: time }), null),
  friendshipAgeInsight: or(obj({ friendsSinceDateTime: time }), null),
  mutualFriendInsight: or(obj({ mutualFriends: record(or(obj({ username: str, displayName: str }), null)) }), null),
});

export function users(http: Http) {
  const insights = new Batch<number, Insight>(
    async (userIds) => {
      const shape = obj({ userInsights: some(obj({ targetUser: id, profileInsights: some(insightEntry) })) });
      const address = url('apis', '/profile-insights-api/v1/multiProfileInsights');
      const { userInsights } = await http.post(address, { userIds, rankingStrategy: 'tc_info_boost' }, shape);
      return new Map(
        userInsights.map(({ targetUser, profileInsights }) => {
          const mutual = profileInsights
            .flatMap((entry) => Object.entries(entry.mutualFriendInsight?.mutualFriends ?? {}))
            .flatMap(([key, friend]) =>
              friend ? [{ id: Number(key), name: friend.username, displayName: friend.displayName }] : [],
            )
            .filter((friend) => Number.isSafeInteger(friend.id) && friend.id > 0);
          const find = (read: (entry: (typeof profileInsights)[number]) => number | undefined) =>
            profileInsights.map(read).find((value) => value !== undefined) ?? null;
          return [
            targetUser,
            {
              created: find((entry) => entry.accountCreationDateInsight?.accountCreatedDateTime),
              friendsSince: find((entry) => entry.friendshipAgeInsight?.friendsSinceDateTime),
              mutual,
            },
          ];
        }),
      );
    },
    50,
    5 * MINUTE,
  );

  return {
    get: (userId: number, signal?: AbortSignal) =>
      http.get(url('users', `/v1/users/${userId}`), user, { ttl: 10 * MINUTE, signal }),

    /** The language in the settings of the account, as in "pt_br". Pages can be in another one. */
    async language(signal?: AbortSignal): Promise<string> {
      const shape = obj({ supportedLocale: obj({ locale: str }) });
      return (await http.get(url('locale', '/v1/locales/user-locale'), shape, { ttl: 0, signal })).supportedLocale.locale;
    },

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
      // Friends who were banned or hide themselves have the number -1.
      const shape = obj({ PageItems: arr(obj({ id: num })), NextCursor: or(str, null) });
      const list = await allPages(async (cursor) => {
        const address = url('friends', `/v1/users/${userId}/friends/find`, { limit: 50, cursor });
        const page = await http.get(address, shape, { ttl: MINUTE, signal });
        return { data: page.PageItems, next: page.NextCursor || null };
      }, 30);
      return list.data.map((friend) => friend.id).filter((friend) => friend > 0);
    },

    /** A hundred of the requests that wait for your answer. Roblox does not keep them in the order of time. */
    async requests(cursor: string | null, signal?: AbortSignal): Promise<PageOf<FriendRequest>> {
      const address = url('friends', '/v1/my/friends/requests', { limit: 100, cursor });
      const { data, next } = await http.get(address, pageOf(request), { ttl: MINUTE, signal });
      return {
        data: data.map(({ id, friendRequest, mutualFriendsList }) => ({
          id,
          sent: friendRequest.sentAt,
          origin: friendRequest.originSourceType,
          universe: friendRequest.sourceUniverseId,
          mutual: mutualFriendsList.length,
        })),
        next,
      };
    },

    /** Friends who are online right now, and what they are playing. */
    async online(userId: number, signal?: AbortSignal): Promise<Present[]> {
      const presence = obj({ lastLocation: or(str, ''), rootPlaceId: or(id, null) });
      const shape = obj({ data: some(obj({ id, userPresence: or(presence, null) })) });
      const { data } = await http.get(url('friends', `/v1/users/${userId}/friends/online`), shape, { ttl: 0, signal });
      return data.map(({ id, userPresence }) => {
        const placeId = userPresence?.rootPlaceId ?? null;
        // Without a place it says "Website" or "Studio", which is not a game.
        return { id, placeId, game: (placeId && userPresence?.lastLocation) || null };
      });
    },

    /** Where these people are right now. */
    async presences(userIds: readonly number[], signal?: AbortSignal): Promise<Presence[]> {
      const shape = obj({ userPresences: some(presence) });
      const found: Presence[] = [];
      for (let start = 0; start < userIds.length; start += 100) {
        const body = { userIds: userIds.slice(start, start + 100) };
        found.push(...(await http.post(url('presence', '/v1/presence/users'), body, shape, { signal })).userPresences);
      }
      return found;
    },

    async isFriend(userId: number, other: number, signal?: AbortSignal): Promise<boolean> {
      const address = url('friends', `/v1/users/${userId}/friends/statuses`, { userIds: other });
      const { data } = await http.get(address, obj({ data: some(obj({ id, status: str })) }), { ttl: MINUTE, signal });
      return data.some((entry) => entry.id === other && entry.status === 'Friends');
    },

    /** Whether somebody follows the person who is signed in. */
    async follows(userId: number, signal?: AbortSignal): Promise<boolean> {
      const shape = obj({ followings: some(obj({ userId: id, isFollowed: bool })) });
      const address = url('friends', '/v1/user/following-exists');
      const { followings } = await http.post(address, { targetUserIds: [userId] }, shape, { signal });
      return followings.some((entry) => entry.userId === userId && entry.isFollowed);
    },

    async counts(userId: number, signal?: AbortSignal): Promise<{ friends: number; followers: number; following: number }> {
      const count = async (kind: string) => {
        const address = url('friends', `/v1/users/${userId}/${kind}/count`);
        return (await http.get(address, obj({ count: num }), { ttl: 5 * MINUTE, signal })).count;
      };
      const [friends, followers, following] = await Promise.all([count('friends'), count('followers'), count('followings')]);
      return { friends, followers, following };
    },

    /** The outfits that somebody saved. */
    outfits: (userId: number, signal?: AbortSignal) =>
      allPages(async (paginationToken) => {
        const address = url('avatar', `/v2/avatar/users/${userId}/outfits`, {
          itemsPerPage: 50,
          isEditable: true,
          paginationToken,
        });
        const shape = obj({ data: some(obj({ id, name: str })), paginationToken: or(str, '') });
        const page = await http.get(address, shape, { ttl: 5 * MINUTE, signal });
        return { data: page.data, next: page.paginationToken || null };
      }, 20),

    /** What is in an outfit. */
    async outfit(outfitId: number, signal?: AbortSignal): Promise<Worn[]> {
      const address = url('avatar', `/v3/outfits/${outfitId}/details`);
      return (await http.get(address, obj({ assets: some(worn) }), { ttl: 5 * MINUTE, signal })).assets;
    },

    /** The friends who have played an experience. */
    async whoPlayed(userId: number, universeId: number, signal?: AbortSignal): Promise<number[]> {
      const address = url('friends', `/v1/users/${userId}/friendsWhoPlayed`);
      const shape = obj({ data: some(obj({ friendUserId: id })) });
      const { data } = await http.get(address, shape, { ttl: 5 * MINUTE, universeId, signal });
      return data.map((entry) => entry.friendUserId);
    },

    /** What Roblox tells the person who is signed in about somebody, or null if nothing. */
    insight: (userId: number) => insights.get(userId),

    /** The communities somebody is in. */
    async communities(userId: number, signal?: AbortSignal): Promise<Membership[]> {
      const { data } = await http.get(url('groups', `/v1/users/${userId}/groups/roles`), obj({ data: some(membership) }), {
        ttl: 5 * MINUTE,
        signal,
      });
      return data.map(({ group: { owner, ...group }, role }) => ({
        ...group,
        role: role.name,
        // Where the owner has no role of their own, Roblox calls them a member like everybody else.
        rank: owner?.userId === userId ? OWNER : role.rank,
      }));
    },

    owns: (userId: number, type: 'Asset' | 'Bundle', itemId: number, signal?: AbortSignal): Promise<boolean> =>
      http.get(url('inventory', `/v1/users/${userId}/items/${type}/${itemId}/is-owned`), bool, { ttl: 10 * MINUTE, signal }),

    /** The kinds of things that an inventory has a list for. */
    async shelves(userId: number, signal?: AbortSignal): Promise<Shelf[]> {
      const kind = obj({ id, displayName: str, type: str });
      const shape = obj({ categories: some(obj({ displayName: str, items: some(kind) })) });
      const { categories } = await http.get(url('inventory', `/v1/users/${userId}/categories`), shape, { ttl: HOUR, signal });
      return categories.flatMap(({ displayName, items }) =>
        items
          .filter((item) => item.type === 'Bundle' || (item.type === 'AssetType' && !ELSEWHERE.has(item.id)))
          .map((item) => ({
            id: item.id,
            group: displayName,
            name: item.displayName,
            type: item.type === 'Bundle' ? 'Bundle' : 'Asset',
          })),
      );
    },

    /** Everything of one kind that somebody has, the newest first. */
    async inventory(
      userId: number,
      { id: shelfId, type }: Pick<Shelf, 'id' | 'type'>,
      pages: number,
      signal?: AbortSignal,
    ): Promise<{ data: Owned[]; complete: boolean }> {
      const query = { limit: 100, sortOrder: 'Desc' };
      const how = { ttl: 5 * MINUTE, signal };
      if (type === 'Bundle') {
        const address = `/v1/users/${userId}/bundles/${shelfId}`;
        const { data, complete } = await allPages(
          (cursor) => http.get(url('catalog', address, { ...query, cursor }), pageOf(obj({ id, name: str })), how),
          pages,
        );
        return { data: data.map((bundle) => ({ assetId: bundle.id, assetName: bundle.name, created: null, type })), complete };
      }
      const address = `/v2/users/${userId}/inventory/${shelfId}`;
      const { data, complete } = await allPages(
        (cursor) => http.get(url('inventory', address, { ...query, cursor }), pageOf(owned), how),
        pages,
      );
      return { data: data.map((entry) => ({ ...entry, type })), complete };
    },

    /** Minutes that this person played each experience in the last seven days, as Roblox counts them. */
    async week(signal?: AbortSignal): Promise<Map<number, number>> {
      const shape = obj({ universeWeeklyScreentimes: some(obj({ universeId: id, weeklyMinutes: num })) });
      const address = url('apis', '/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe');
      const { universeWeeklyScreentimes } = await http.get(address, shape, { ttl: 5 * MINUTE, signal });
      return new Map(universeWeeklyScreentimes.map((entry) => [entry.universeId, entry.weeklyMinutes]));
    },

    /** Somebody by the name after the @, or null when nobody has it. */
    async byName(name: string, signal?: AbortSignal): Promise<Person | null> {
      const shape = obj({ data: some(obj({ id, name: str, displayName: str })) });
      const body = { usernames: [name], excludeBannedUsers: false };
      return (await http.post(url('users', '/v1/usernames/users'), body, shape, { signal })).data[0] ?? null;
    },

    async names(userIds: number[], signal?: AbortSignal): Promise<Map<number, string>> {
      return new Map((await this.people(userIds, signal)).map((person) => [person.id, person.name]));
    },

    /**
     * Roblox stops giving names after about three hundred people. The service behind its own lists gives more of them,
     * but has no name for a deleted account, so those are asked for here.
     */
    async people(userIds: number[], signal?: AbortSignal): Promise<Person[]> {
      if (userIds.length <= 100) return this.named(userIds, signal);
      const found: Person[] = [];
      const deleted: number[] = [];
      const names = obj({ username: or(str, ''), displayName: or(str, '') });
      const shape = obj({ profileDetails: some(obj({ userId: id, names, isDeleted: or(bool, false) })) });
      const fields = ['names.username', 'names.displayName', 'isDeleted'];
      // For more than two hundred at a time it answers with nobody.
      for (let start = 0; start < userIds.length; start += 200) {
        const body = { userIds: userIds.slice(start, start + 200), fields };
        const address = url('apis', '/user-profile-api/v1/user/profiles/get-profiles');
        for (const { userId, names, isDeleted } of (await http.post(address, body, shape, { signal })).profileDetails) {
          if (isDeleted) deleted.push(userId);
          else if (names.username)
            found.push({ id: userId, name: names.username, displayName: names.displayName || names.username });
        }
      }
      return [...found, ...(await this.named(deleted, signal))];
    },

    async named(userIds: number[], signal?: AbortSignal): Promise<Person[]> {
      const found: Person[] = [];
      const shape = obj({ data: some(obj({ id, name: str, displayName: or(str, '') })) });
      for (let start = 0; start < userIds.length; start += 100) {
        const body = { userIds: userIds.slice(start, start + 100), excludeBannedUsers: false };
        const { data } = await http.post(url('users', '/v1/users'), body, shape, { signal });
        found.push(...data.map((person) => ({ ...person, displayName: person.displayName || person.name })));
      }
      return found;
    },
  };
}
