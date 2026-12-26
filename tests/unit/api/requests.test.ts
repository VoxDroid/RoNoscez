import { describe, expect, it } from 'vitest';
import { type Api, createApi } from '../../../src/api/index.ts';
import { Http } from '../../../src/core/http.ts';
import { FakeRoblox } from '../../support/roblox.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ISO = '2026-01-02T03:04:05Z';

/** Fits every service that answers with a list or with one of these fields. */
const ANSWER = {
  data: [],
  gamePasses: [],
  searchResults: [],
  assets: [],
  PageItems: [],
  priceDataPoints: [],
  volumeDataPoints: [],
  universeWeeklyScreentimes: [],
  userInsights: [],
  universeId: 1,
  robux: 1,
  Updated: ISO,
  id: 1,
  itemType: 'Asset',
  name: 'n',
  displayName: 'n',
  memberCount: 1,
  created: ISO,
  categories: [],
  developerProducts: [],
  enabled: true,
  statistics: { pastDayAwardedCount: 1, awardedCount: 1, winRatePercentage: 1 },
};

type Ask = (api: Api, signal?: AbortSignal) => Promise<unknown>;

function setup() {
  let time = 1_000_000;
  const roblox = new FakeRoblox({
    'inventory /v1/users/5/items/Asset/9/is-owned': () => new Response('true'),
    ...Object.fromEntries(
      ['*', '*/*', '*/*/*', '*/*/*/*', '*/*/*/*/*', '*/*/*/*/*/*'].flatMap((path) =>
        ['apis', 'avatar', 'badges', 'catalog', 'develop', 'economy', 'friends', 'games', 'groups', 'inventory', 'users'].map(
          (service) => [`${service} /${path}`, ANSWER],
        ),
      ),
    ),
  });
  const http = new Http({
    fetch: roblox.fetch as typeof fetch,
    now: () => time,
    sleep: async () => undefined,
    token: () => null,
  });
  return { api: createApi(http), roblox, wait: (ms: number) => (time += ms) };
}

const READS: [name: string, address: string, keptFor: number, ask: Ask][] = [
  ['community', 'https://groups.roblox.com/v1/groups/7', 5 * MINUTE, (api, signal) => api.communities.get(7, signal)],
  [
    'age of a community',
    'https://groups.roblox.com/v2/groups?groupIds=7',
    HOUR,
    (api, signal) => api.communities.created(7, signal),
  ],
  [
    'experiences of a community',
    'https://games.roblox.com/v2/groups/7/games?accessFilter=2&limit=100&sortOrder=Desc',
    5 * MINUTE,
    (api, signal) => api.communities.experiences(7, signal),
  ],
  [
    'experience of a place',
    'https://apis.roblox.com/universes/v1/places/20/universe',
    HOUR,
    (api, signal) => api.experiences.ofPlace(20, signal),
  ],
  [
    'places',
    'https://develop.roblox.com/v2/universes/1/places?limit=100&sortOrder=Asc',
    10 * MINUTE,
    (api, signal) => api.experiences.places(1, signal),
  ],
  [
    'badges',
    'https://badges.roblox.com/v1/universes/1/badges?limit=100&sortOrder=Asc',
    10 * MINUTE,
    (api, signal) => api.experiences.badges(1, signal),
  ],
  [
    'dates of badges',
    'https://badges.roblox.com/v1/users/5/badges/awarded-dates?badgeIds=1%2C2',
    5 * MINUTE,
    (api, signal) => api.experiences.badgeDates(5, [1, 2], signal),
  ],
  [
    'passes',
    'https://apis.roblox.com/game-passes/v1/universes/1/game-passes?passView=Full&pageSize=100',
    5 * MINUTE,
    (api, signal) => api.experiences.passes(1, signal),
  ],
  [
    'item',
    'https://catalog.roblox.com/v1/catalog/items/1/details?itemType=Asset',
    MINUTE,
    (api, signal) => api.items.get(1, 'Asset', signal),
  ],
  ['change of an item', 'https://economy.roblox.com/v2/assets/1/details', HOUR, (api, signal) => api.items.updated(1, signal)],
  [
    'history of an item',
    'https://apis.roblox.com/marketplace-sales/v1/item/abc/resale-data',
    10 * MINUTE,
    (api, signal) => api.items.history('abc', signal),
  ],
  ['balance', 'https://economy.roblox.com/v1/users/5/currency', MINUTE, (api, signal) => api.money.balance(5, signal)],
  [
    'purchases',
    'https://apis.roblox.com/transaction-records/v1/users/5/transactions?transactionType=Purchase&itemPricingType=PaidAndLimited&limit=100',
    5 * MINUTE,
    (api, signal) => api.money.purchases(5, null, signal),
  ],
  [
    'search for experiences',
    'https://apis.roblox.com/search-api/omni-search?searchQuery=x&pageType=all&sessionId=s',
    MINUTE,
    (api, signal) => api.search.experiences('x', 's', signal),
  ],
  [
    'search for people',
    'https://apis.roblox.com/search-api/omni-search?searchQuery=x&verticalType=user&sessionId=00000000-0000-4000-8000-000000000000',
    MINUTE,
    (api, signal) => api.search.people('x', null, signal),
  ],
  [
    'friend requests',
    'https://friends.roblox.com/v1/my/friends/requests?limit=100',
    MINUTE,
    (api, signal) => api.users.requests(null, signal),
  ],
  [
    'search for communities',
    'https://groups.roblox.com/v1/groups/search/lookup?groupName=x',
    MINUTE,
    (api, signal) => api.search.communities('x', signal),
  ],
  [
    'servers',
    'https://games.roblox.com/v1/games/20/servers/Public?sortOrder=Asc&excludeFullGames=true&limit=100',
    15_000,
    (api, signal) => api.servers.list(20, 'fewest', null, signal),
  ],
  [
    'nearest servers',
    'https://games.roblox.com/v2/games/20/servers/Public?orderBy=BestLatency&excludeFullGames=true&limit=100',
    15_000,
    (api, signal) => api.servers.nearest(20, signal),
  ],
  ['user', 'https://users.roblox.com/v1/users/5', 10 * MINUTE, (api, signal) => api.users.get(5, signal)],
  [
    'collectibles',
    'https://inventory.roblox.com/v1/users/5/assets/collectibles?limit=100&sortOrder=Asc',
    5 * MINUTE,
    (api, signal) => api.users.collectibles(5, signal),
  ],
  ['outfit', 'https://avatar.roblox.com/v2/avatar/users/5/avatar', 5 * MINUTE, (api, signal) => api.users.wearing(5, signal)],
  [
    'friends',
    'https://friends.roblox.com/v1/users/5/friends/find?limit=50',
    MINUTE,
    (api, signal) => api.users.friends(5, signal),
  ],
  [
    'time this week',
    'https://apis.roblox.com/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe',
    5 * MINUTE,
    (api, signal) => api.users.week(signal),
  ],
  [
    'communities of somebody',
    'https://groups.roblox.com/v2/users/5/groups/roles',
    5 * MINUTE,
    (api, signal) => api.users.communities(5, signal),
  ],
  [
    'whether somebody owns an item',
    'https://inventory.roblox.com/v1/users/5/items/Asset/9/is-owned',
    10 * MINUTE,
    (api, signal) => api.users.owns(5, 'Asset', 9, signal),
  ],
  [
    'lists of an inventory',
    'https://inventory.roblox.com/v1/users/5/categories',
    60 * MINUTE,
    (api, signal) => api.users.shelves(5, signal),
  ],
  [
    'one list of an inventory',
    'https://inventory.roblox.com/v2/users/5/inventory/8?limit=100&sortOrder=Desc',
    5 * MINUTE,
    (api, signal) => api.users.inventory(5, { id: 8, type: 'Asset' }, 1, signal),
  ],
  [
    'one list of bundles in an inventory',
    'https://catalog.roblox.com/v1/users/5/bundles/4?limit=100&sortOrder=Desc',
    5 * MINUTE,
    (api, signal) => api.users.inventory(5, { id: 4, type: 'Bundle' }, 1, signal),
  ],
  ['one badge', 'https://badges.roblox.com/v1/badges/3', MINUTE, (api, signal) => api.experiences.badge(3, signal)],
  [
    'products',
    'https://apis.roblox.com/developer-products/v2/universes/9/developerproducts?limit=100',
    5 * MINUTE,
    (api, signal) => api.experiences.products(9, signal),
  ],
];

const POSTS: [name: string, ask: Ask][] = [
  ['items', (api, signal) => api.items.many([{ id: 1, type: 'Asset' }], signal)],
  ['user by name', (api, signal) => api.search.user('x', signal)],
  ['names', (api, signal) => api.users.names([5], signal)],
];

describe('what is asked, and how long the answer is kept', () => {
  it.each(READS)('%s', async (_, address, keptFor, ask) => {
    const { api, roblox, wait } = setup();
    await ask(api);
    expect(roblox.calls.map((call) => [call.method, call.url.href])).toEqual([['GET', address]]);
    wait(keptFor - 1);
    await ask(api);
    expect(roblox.calls).toHaveLength(1);
    wait(1);
    await ask(api);
    expect(roblox.calls).toHaveLength(2);
  });

  it('experiences and votes, a minute each', async () => {
    const { api, roblox } = setup();
    await Promise.all([api.experiences.get(1), api.experiences.votes(1)]);
    expect(roblox.calls.map((call) => call.url.href)).toEqual([
      'https://games.roblox.com/v1/games?universeIds=1',
      'https://games.roblox.com/v1/games/votes?universeIds=1',
    ]);
  });
});

it.each([...READS.map(([name, , , ask]) => [name, ask] as const), ...POSTS])(
  '%s: asks nothing for somebody who has left',
  async (_, ask) => {
    const { api, roblox } = setup();
    await expect(ask(api, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
    expect(roblox.calls).toHaveLength(0);
  },
);

it('looks up names in groups of at most a hundred, banned people too', async () => {
  const { api, roblox } = setup();
  const ids = Array.from({ length: 200 }, (_, index) => index + 1);
  await api.users.names(ids);
  expect(roblox.calls.map((call) => call.body)).toEqual([
    { userIds: ids.slice(0, 100), excludeBannedUsers: false },
    { userIds: ids.slice(100), excludeBannedUsers: false },
  ]);
});
