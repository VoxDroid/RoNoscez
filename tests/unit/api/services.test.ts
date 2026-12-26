import { afterEach, describe, expect, it, vi } from 'vitest';
import { fullPriceOf, type Item, isLimited, priceOf } from '../../../src/api/items.ts';
import { currentUser } from '../../../src/api/users.ts';
import { h } from '../../../src/core/dom.ts';
import { type Call, FakeRoblox, fakeApi } from '../../support/roblox.ts';

const ISO = '2026-01-02T03:04:05Z';
const TIME = Date.parse(ISO);

function setup(routes: Record<string, unknown>) {
  const roblox = new FakeRoblox(routes);
  return { roblox, api: fakeApi(roblox) };
}
const query = (call: Call | undefined) => Object.fromEntries(call?.url.searchParams ?? []);
/** Answers a paged list: page 1, then page 2. */
const twoPages = (first: unknown, second: unknown) => (call: Call) =>
  call.url.searchParams.has('cursor') ? { data: [second], nextPageCursor: null } : { data: [first], nextPageCursor: 'p2' };

describe('communities', () => {
  it('reads a community, its age and its experiences', async () => {
    const work = (id: number) => ({ id, name: `W${id}`, rootPlace: { id: id * 10 }, created: ISO, updated: ISO });
    const { api, roblox } = setup({
      'groups /v1/groups/7': { id: 7, name: 'Roblox', memberCount: 5, secret: 1 },
      'groups /v2/groups': { data: [{ created: ISO }] },
      'games /v2/groups/7/games': twoPages(work(1), { ...work(2), placeVisits: 9 }),
    });
    expect(await api.communities.get(7)).toEqual({
      id: 7,
      name: 'Roblox',
      memberCount: 5,
      description: '',
      owner: null,
      publicEntryAllowed: false,
    });
    expect(await api.communities.created(7)).toBe(TIME);
    const { data, complete } = await api.communities.experiences(7);
    expect(complete).toBe(true);
    expect(data.map((entry) => [entry.id, entry.placeVisits, entry.rootPlace.id])).toEqual([
      [1, 0, 10],
      [2, 9, 20],
    ]);
    expect(query(roblox.to('games /v2/groups/7/games')[1])).toEqual({
      accessFilter: '2',
      limit: '100',
      sortOrder: 'Desc',
      cursor: 'p2',
    });
  });

  it('has no age for a community that is gone', async () => {
    expect(await setup({ 'groups /v2/groups': { data: [] } }).api.communities.created(7)).toBeNull();
  });
});

describe('experiences', () => {
  const details = (id: number) => ({
    id,
    rootPlaceId: id * 10,
    name: `G${id}`,
    creator: { id: 1, name: 'C', type: 'User' },
    visits: 5,
    maxPlayers: 10,
    created: ISO,
    updated: ISO,
    playing: null,
  });

  it('puts lookups together', async () => {
    const { api, roblox } = setup({
      'games /v1/games': { data: [details(1), details(2)] },
      'games /v1/games/votes': { data: [{ id: 1, upVotes: 3, downVotes: 1 }] },
    });
    const [one, two, gone] = await Promise.all([api.experiences.get(1), api.experiences.get(2), api.experiences.get(3)]);
    expect(one).toMatchObject({ rootPlaceId: 10, playing: 0, genre_l1: '', genre_l2: '', favoritedCount: 0, created: TIME });
    expect(two?.name).toBe('G2');
    expect(gone).toBeNull();
    expect(roblox.to('games /v1/games').map(query)).toEqual([{ universeIds: '1,2,3' }]);
    expect(await api.experiences.votes(1)).toEqual({ id: 1, upVotes: 3, downVotes: 1 });
  });

  it('finds the experience of a place', async () => {
    const { api } = setup({
      'apis /universes/v1/places/20/universe': { universeId: 2 },
      'apis /universes/v1/places/30/universe': { universeId: null },
    });
    expect(await api.experiences.ofPlace(20)).toBe(2);
    expect(await api.experiences.ofPlace(30)).toBeNull();
  });

  it('lists places and badges to the end', async () => {
    const place = (id: number) => ({ id, name: `P${id}`, created: ISO, updated: ISO });
    const badge = (id: number) => ({
      id,
      displayName: `B${id}`,
      enabled: true,
      created: ISO,
      statistics: { pastDayAwardedCount: 1, awardedCount: 2, winRatePercentage: 0.5 },
    });
    const { api } = setup({
      'develop /v2/universes/1/places': twoPages({ ...place(1), isRootPlace: true }, place(2)),
      'badges /v1/universes/1/badges': twoPages(badge(1), badge(2)),
    });
    expect((await api.experiences.places(1)).data.map((entry) => entry.isRootPlace)).toEqual([true, false]);
    expect((await api.experiences.badges(1)).data.map((entry) => entry.displayDescription)).toEqual(['', '']);
  });

  it('asks for badge dates a hundred at a time', async () => {
    const { api, roblox } = setup({
      'badges /v1/users/5/badges/awarded-dates': (call: Call) => ({
        data: [{ badgeId: Number(call.url.searchParams.get('badgeIds')?.split(',')[0]), awardedDate: ISO }],
      }),
    });
    const ids = Array.from({ length: 101 }, (_, index) => index + 1);
    expect(await api.experiences.badgeDates(5, ids)).toEqual(
      new Map([
        [1, TIME],
        [101, TIME],
      ]),
    );
    expect(roblox.calls.map((call) => call.url.searchParams.get('badgeIds')?.split(',').length)).toEqual([100, 1]);
    expect(await api.experiences.badgeDates(5, [])).toEqual(new Map());
    expect(roblox.calls).toHaveLength(2);
  });

  it('lists passes, with a different kind of cursor', async () => {
    const pass = (id: number, price: number | null) => ({ id, displayName: `P${id}`, price, isForSale: true, created: ISO });
    const { api, roblox } = setup({
      'apis /game-passes/v1/universes/1/game-passes': (call: Call) =>
        call.url.searchParams.has('pageToken')
          ? { gamePasses: [pass(2, null)], nextPageToken: '' }
          : { gamePasses: [pass(1, 5)], nextPageToken: 't' },
    });
    const { data, complete } = await api.experiences.passes(1);
    expect(complete).toBe(true);
    expect(data.map((entry) => [entry.price, entry.isOwned])).toEqual([
      [5, false],
      [null, false],
    ]);
    expect(query(roblox.calls[1])).toEqual({ passView: 'Full', pageSize: '100', pageToken: 't' });
  });
});

describe('items', () => {
  const base = { id: 1, itemType: 'Asset', name: 'Hat' };

  it('reads one item with safe values for what is missing', async () => {
    const { api, roblox } = setup({ 'catalog /v1/catalog/items/1/details': base });
    expect(await api.items.get(1, 'Asset')).toEqual({
      ...base,
      itemCreatedUtc: null,
      creatorName: '',
      creatorType: 'User',
      creatorTargetId: 0,
      price: null,
      discountInformation: null,
      lowestResalePrice: 0,
      favoriteCount: 0,
      isOffSale: false,
      totalQuantity: 0,
      unitsAvailableForConsumption: 0,
      collectibleItemId: null,
      itemRestrictions: [],
      description: '',
      taxonomy: [],
      productId: null,
      offSaleDeadline: null,
      saleLocationType: '',
      isRecolorable: false,
      bundledItems: [],
      assetType: null,
      owned: false,
    });
    expect(query(roblox.calls[0])).toEqual({ itemType: 'Asset' });
  });

  it('reads which kind of asset it is, and whether you have it', async () => {
    const { api } = setup({ 'catalog /v1/catalog/items/1/details': { ...base, assetType: 8, owned: true } });
    expect(await api.items.get(1, 'Asset')).toMatchObject({ assetType: 8, owned: true });
  });

  it('reads many in one request, and none without a request', async () => {
    const { api, roblox } = setup({ 'catalog /v1/catalog/items/details': { data: [base, { id: 'broken' }] } });
    expect(await api.items.many([])).toEqual([]);
    expect(roblox.calls).toHaveLength(0);
    expect(
      await api.items.many([
        { id: 1, type: 'Asset' },
        { id: 2, type: 'Bundle' },
      ]),
    ).toHaveLength(1);
    expect(roblox.calls[0]?.body).toEqual({
      items: [
        { itemType: 'Asset', id: 1 },
        { itemType: 'Bundle', id: 2 },
      ],
    });
  });

  it('asks about a hundred at a time, and keeps the answers in order', async () => {
    const { api, roblox } = setup({
      'catalog /v1/catalog/items/details': (call: Call) => ({
        data: (call.body as { items: { id: number }[] }).items.map(({ id }) => ({ ...base, id })),
      }),
    });
    const wanted = Array.from({ length: 201 }, (_, index) => ({ id: index + 1, type: 'Asset' as const }));
    const found = await api.items.many(wanted);
    expect(found.map(({ id }) => id)).toEqual(wanted.map(({ id }) => id));
    expect(roblox.calls.map((call) => (call.body as { items: unknown[] }).items.length)).toEqual([100, 100, 1]);
  });

  it('reads when it changed and sorts its history', async () => {
    const { api, roblox } = setup({
      'economy /v2/assets/1/details': { Updated: ISO },
      'apis /marketplace-sales/v1/item/*/resale-data': {
        priceDataPoints: [
          { value: 2, date: '2026-01-02T00:00:00Z' },
          { value: 1, date: '2026-01-01T00:00:00Z' },
        ],
        volumeDataPoints: [
          { value: 9, date: '2026-01-03T00:00:00Z' },
          { value: 8, date: '2026-01-01T00:00:00Z' },
        ],
      },
    });
    expect(await api.items.updated(1)).toBe(TIME);
    const { prices, sales } = await api.items.history('a/../b');
    expect(prices.map((point) => point.value)).toEqual([1, 2]);
    expect(sales.map((point) => point.value)).toEqual([8, 9]);
    expect(roblox.calls[1]?.url.pathname).toBe('/marketplace-sales/v1/item/a%2F..%2Fb/resale-data');
  });

  it('knows what is limited and what something costs', () => {
    const entry = (change: Partial<Item>) =>
      ({ itemRestrictions: [], lowestResalePrice: 0, isOffSale: false, price: 10, ...change }) as unknown as Item;
    expect(isLimited(entry({ itemRestrictions: ['LimitedUnique'] }))).toBe(true);
    expect(isLimited(entry({ itemRestrictions: ['Collectible'] }))).toBe(true);
    expect(isLimited(entry({ itemRestrictions: ['ThirteenPlus', 'Limited'] }))).toBe(true);
    expect(isLimited(entry({ itemRestrictions: ['ThirteenPlus'] }))).toBe(false);
    expect(priceOf(entry({}))).toBe(10);
    expect(priceOf(entry({ price: 0 }))).toBe(0);
    expect(priceOf(entry({ isOffSale: true }))).toBeNull();
    expect(priceOf(entry({ lowestResalePrice: 700, isOffSale: true }))).toBe(700);
    // Sold out with no owner who sells. The price it once had is not a price any more.
    const limited = { itemRestrictions: ['Limited'], unitsAvailableForConsumption: 0 };
    expect(priceOf(entry({ ...limited, price: 1000 }))).toBeNull();
    expect(priceOf(entry({ ...limited, price: 1000, unitsAvailableForConsumption: 3 }))).toBe(1000);
  });
});

describe('money', () => {
  it('reads the balance and purchases', async () => {
    const { api, roblox } = setup({
      'economy /v1/users/5/currency': { robux: 1234 },
      'apis /transaction-records/v1/users/5/transactions': {
        data: [
          {
            created: ISO,
            agent: { name: 'Seller' },
            details: { name: 'Hat', type: 'Asset', place: { name: 'Game' } },
            currency: { amount: -5 },
          },
          { created: ISO, currency: { amount: -1 } },
          { created: ISO },
        ],
        nextPageCursor: 'n',
      },
    });
    expect(await api.money.balance(5)).toBe(1234);
    const { data, next } = await api.money.purchases(5, null);
    expect(next).toBe('n');
    expect(data).toEqual([
      {
        created: TIME,
        agent: { name: 'Seller' },
        details: { id: 0, name: 'Hat', type: 'Asset', place: { name: 'Game', universeId: 0 }, counterPartyName: '' },
        currency: { amount: -5, type: 'Robux' },
        isPending: false,
      },
      {
        created: TIME,
        agent: null,
        details: { id: 0, name: '', type: '', place: null, counterPartyName: '' },
        currency: { amount: -1, type: 'Robux' },
        isPending: false,
      },
    ]);
    expect(query(roblox.calls[1])).toEqual({ transactionType: 'Purchase', itemPricingType: 'PaidAndLimited', limit: '100' });
  });
});

describe('search', () => {
  it('finds experiences, a user and communities', async () => {
    const { api, roblox } = setup({
      'apis /search-api/omni-search': {
        searchResults: [
          { contents: [{ universeId: 1, rootPlaceId: 10, name: 'A' }] },
          { contentGroupType: 'Ad' },
          { contents: [{ universeId: 2, rootPlaceId: 20, name: 'B', playerCount: 4 }, { name: 'broken' }] },
        ],
      },
      'users /v1/usernames/users': { data: [{ id: 1, name: 'roblox', displayName: 'Roblox' }] },
      'groups /v1/groups/search/lookup': { data: [{ id: 7, name: 'R' }] },
    });
    expect((await api.search.experiences('a&b=c', 's')).map((game) => [game.universeId, game.playerCount])).toEqual([
      [1, 0],
      [2, 4],
    ]);
    expect(query(roblox.calls[0])).toEqual({ searchQuery: 'a&b=c', pageType: 'all', sessionId: 's' });
    expect((await api.search.user('roblox'))?.id).toBe(1);
    expect(roblox.calls[1]?.body).toEqual({ usernames: ['roblox'], excludeBannedUsers: false });
    expect(await api.search.communities('r')).toEqual([{ id: 7, name: 'R', memberCount: 0 }]);
  });

  it('finds items by a part of their name', async () => {
    const hat = { id: 5, itemType: 'Asset', name: 'Hat', creatorName: 'Maker' };
    const { api, roblox } = setup({
      'catalog /v1/search/items/details': {
        data: [hat, { id: 6, itemType: 'Bundle', name: 'Knight' }, { id: 7, itemType: 'Odd' }],
      },
    });
    expect(await api.search.items('h&t')).toEqual([hat, { id: 6, itemType: 'Bundle', name: 'Knight', creatorName: '' }]);
    expect(query(roblox.calls[0])).toEqual({ Category: '1', Keyword: 'h&t', Limit: '10' });
  });

  it('knows the price before what a membership saves', () => {
    const entry = (change: Partial<Item>) =>
      ({
        itemRestrictions: [],
        lowestResalePrice: 0,
        isOffSale: false,
        price: 76,
        discountInformation: null,
        ...change,
      }) as unknown as Item;
    const plus = { discountInformation: { originalPrice: 95 } };
    expect([priceOf(entry(plus)), fullPriceOf(entry(plus))]).toEqual([76, 95]);
    expect(fullPriceOf(entry({ discountInformation: { originalPrice: 0 } }))).toBe(76);
    expect(fullPriceOf(entry({}))).toBe(76);
    expect(fullPriceOf(entry({ ...plus, isOffSale: true }))).toBeNull();
  });

  it('has null for a name nobody has', async () => {
    expect(await setup({ 'users /v1/usernames/users': { data: [] } }).api.search.user('nobody')).toBeNull();
  });
});

describe('servers', () => {
  it('lists servers in both orders and the nearest ones', async () => {
    const { api, roblox } = setup({
      'games /v1/games/20/servers/Public': { data: [{ id: 'a', maxPlayers: 8 }], nextPageCursor: null },
      'games /v2/games/20/servers/Public': { data: [{ id: 'b', maxPlayers: 8, playing: 3, ping: 40, fps: 60, friendCount: 1 }] },
    });
    const { data } = await api.servers.list(20, 'fewest', null);
    expect(data).toEqual([
      { id: 'a', maxPlayers: 8, playing: 0, ping: null, fps: null, friendCount: 0, playerTokens: [], players: [] },
    ]);
    await api.servers.list(20, 'most', 'c');
    expect(roblox.calls.map((call) => call.url.searchParams.get('sortOrder'))).toEqual(['Asc', 'Desc']);
    expect(roblox.calls[1]?.url.searchParams.get('cursor')).toBe('c');
    expect(await api.servers.nearest(20)).toEqual([
      { id: 'b', maxPlayers: 8, playing: 3, ping: 40, fps: 60, friendCount: 1, playerTokens: [], players: [] },
    ]);
    expect(roblox.calls[2]?.url.searchParams.get('orderBy')).toBe('BestLatency');
  });

  it('forget makes the next look a fresh one', async () => {
    const { api, roblox } = setup({ 'games /v1/games/20/servers/Public': { data: [] } });
    await api.servers.list(20, 'most', null);
    await api.servers.list(20, 'most', null);
    expect(roblox.calls).toHaveLength(1);
    api.forget('https://games.roblox.com/v1/games/20/servers/');
    await api.servers.list(20, 'most', null);
    expect(roblox.calls).toHaveLength(2);
  });
});

describe('notifications', () => {
  it('has the kind and the texts of the state that each is in, and none that is not there', async () => {
    const entry = (currentState: string, textBody: unknown[]) => ({
      content: {
        notificationType: 'GroupShout',
        currentState,
        states: { now: { visualItems: { textBody } }, broken: { visualItems: null } },
      },
    });
    const { api, roblox } = setup({
      'notifications /v2/stream-notifications/get-recent': [
        entry('now', [{ title: { text: 'A' }, label: { text: 'B' } }, { label: { text: 'C' } }]),
        entry('broken', []),
        entry('constructor', []),
        { content: null },
      ],
    });
    expect(await api.notifications.recent(20)).toEqual([
      { type: 'GroupShout', texts: ['A', 'B', 'C'] },
      { type: 'GroupShout', texts: [] },
      { type: 'GroupShout', texts: [] },
    ]);
    expect(query(roblox.calls[0])).toEqual({ maxRows: '20', startIndex: '20' });
    expect(roblox.calls[0]?.method).toBe('GET');
  });
});

describe('private servers', () => {
  const mine = (id: number, extra = {}) => ({
    id,
    universeId: 2,
    rootPlaceId: 3,
    universeName: 'Tower',
    serverName: 'Mine',
    expirationTime: ISO,
    status: 'Active',
    hasPurchaseSchedule: true,
    renewalPrice: { priceInRobux: 100, discounts: [] },
    ...extra,
  });
  const LIST = 'apis /private-servers-api-v2/v2/users/7/private-servers';

  it('are read to the end, and one that makes no sense is left out', async () => {
    const { api, roblox } = setup({
      [LIST]: (call: Call) =>
        call.url.searchParams.has('pageToken')
          ? { privateServers: [mine(3, { renewalPrice: null })], nextPageToken: null }
          : { privateServers: [mine(1), mine(2, { expirationTime: 'soon' })], nextPageToken: 'on' },
    });
    const { data, complete } = await api.servers.own(7);
    expect(complete).toBe(true);
    expect(data.map((entry) => [entry.id, entry.expirationTime, entry.renewalPrice])).toEqual([
      [1, TIME, { priceInRobux: 100 }],
      [3, TIME, null],
    ]);
    expect(roblox.calls.map((call) => query(call))).toEqual([{ pageSize: '100' }, { pageSize: '100', pageToken: 'on' }]);
  });
});

describe('thumbnails', () => {
  it('asks for many at once and uses only finished pictures from a safe address', async () => {
    const { api, roblox } = setup({
      'thumbnails /v1/batch': {
        data: [
          { requestId: 'GameIcon:1', state: 'Completed', imageUrl: 'https://tr.rbxcdn.com/1' },
          { requestId: 'Asset:2', state: 'Pending', imageUrl: 'https://tr.rbxcdn.com/2' },
          { requestId: 'Asset:3', state: 'Completed', imageUrl: 'javascript:alert(1)' },
          { requestId: 'Asset:4', state: 'Completed' },
        ],
      },
    });
    const { thumbnails } = api;
    expect(
      await Promise.all([
        thumbnails.get('GameIcon', 1),
        thumbnails.get('Asset', 2),
        thumbnails.get('Asset', 3),
        thumbnails.get('Asset', 4),
      ]),
    ).toEqual(['https://tr.rbxcdn.com/1', null, null, null]);
    expect(roblox.calls).toHaveLength(1);
    expect((roblox.calls[0] as unknown as { body: unknown[] }).body[0]).toEqual({
      requestId: 'GameIcon:1',
      type: 'GameIcon',
      targetId: 1,
      size: '150x150',
      format: 'Webp',
    });
  });
});

describe('users', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['156', 156],
    ['', null],
    ['0', null],
    ['-4', null],
    ['1.5', null],
    ['me', null],
  ])('data-userid "%s" is %s', (value, id) => {
    document.head.append(h('meta', { name: 'user-data', 'data-userid': value }));
    expect(currentUser()).toBe(id);
  });

  it.each([
    ['156', 156],
    ['', null],
  ])('on a page that Roblox has rebuilt, the page itself says it: "%s"', (value, id) => {
    document.documentElement.dataset['user'] = value;
    expect(currentUser()).toBe(id);
    document.documentElement.removeAttribute('data-user');
  });

  it('nobody is signed in without the tag and the header', () => {
    expect(currentUser()).toBeNull();
  });

  it.each([
    ['/users/156/profile', 156],
    ['/users/profile/156', null],
  ])('without the tag, the name in the header says who it is: %s', (address, id) => {
    const link = h('a', { href: address });
    const header = h('div', { id: 'header' }, h('div', { class: 'age-bracket-label' }, link));
    document.body.append(header, h('a', { href: '/users/9/profile' }));
    expect(currentUser()).toBe(id);
    document.head.append(h('meta', { name: 'user-data', 'data-userid': '7' }));
    expect(currentUser()).toBe(7);
    header.remove();
  });

  it('reads a user, collectibles and what they wear', async () => {
    const { api } = setup({
      'users /v1/users/5': { id: 5, name: 'a', displayName: 'A', created: ISO },
      'inventory /v1/users/5/assets/collectibles': twoPages(
        { userAssetId: 1, assetId: 2, name: 'Hat' },
        { userAssetId: 2, assetId: 3, name: 'Cap', serialNumber: 7, recentAveragePrice: 90, isOnHold: true },
      ),
      'avatar /v2/avatar/users/5/avatar': { assets: [{ id: 9, name: 'Shirt', assetType: { name: 'Shirt' } }] },
    });
    expect(await api.users.get(5)).toEqual({ id: 5, name: 'a', displayName: 'A', created: TIME, isBanned: false });
    expect((await api.users.collectibles(5)).data).toEqual([
      { userAssetId: 1, assetId: 2, name: 'Hat', serialNumber: null, recentAveragePrice: 0, isOnHold: false },
      { userAssetId: 2, assetId: 3, name: 'Cap', serialNumber: 7, recentAveragePrice: 90, isOnHold: true },
    ]);
    expect(await api.users.wearing(5)).toEqual([{ id: 9, name: 'Shirt', assetType: { name: 'Shirt' } }]);
  });

  it('leaves out friends who were banned or hide themselves, and keeps the others', async () => {
    const { api } = setup({
      'friends /v1/users/5/friends/find': { PageItems: [{ id: 2 }, { id: -1 }, { id: 3 }], NextCursor: null },
    });
    expect(await api.users.friends(5)).toEqual([2, 3]);
  });

  it('reads a whole friends list, and fails rather than losing somebody', async () => {
    const { api } = setup({
      'friends /v1/users/5/friends/find': (call: Call) =>
        call.url.searchParams.has('cursor')
          ? { PageItems: [{ id: 2 }], NextCursor: '' }
          : { PageItems: [{ id: 1 }], NextCursor: 'x' },
      'friends /v1/users/6/friends/find': { PageItems: [{ id: 1 }, { id: 'odd' }] },
    });
    expect(await api.users.friends(5)).toEqual([1, 2]);
    await expect(api.users.friends(6)).rejects.toMatchObject({ kind: 'shape' });
  });

  it('reads who is online, and calls only a place a game', async () => {
    const { api, roblox } = setup({
      'friends /v1/users/5/friends/online': {
        data: [
          { id: 1, userPresence: { lastLocation: 'Tower', rootPlaceId: 9 } },
          { id: 2, userPresence: { lastLocation: 'Website', rootPlaceId: null } },
          { id: 3, userPresence: { rootPlaceId: 9 } },
          { id: 4 },
          { id: 'odd' },
        ],
      },
    });
    expect(await api.users.online(5)).toEqual([
      { id: 1, game: 'Tower', placeId: 9 },
      { id: 2, game: null, placeId: null },
      { id: 3, game: null, placeId: 9 },
      { id: 4, game: null, placeId: null },
    ]);
    await api.users.online(5);
    expect(roblox.calls).toHaveLength(2);
  });

  it.each([
    [{ id: 8, status: 'Friends' }, true],
    [{ id: 8, status: 'NotFriends' }, false],
    [{ id: 9, status: 'Friends' }, false],
  ])('with %j, being a friend is %s', async (entry, expected) => {
    const { api } = setup({ 'friends /v1/users/5/friends/statuses': { data: [entry] } });
    expect(await api.users.isFriend(5, 8)).toBe(expected);
  });

  it('asks who played each experience on its own', async () => {
    const { api, roblox } = setup({
      'friends /v1/users/5/friendsWhoPlayed': (call: Call) => ({
        data: [{ friendUserId: Number(call.headers['roblox-universe-id']), lastPlayedTimestamp: null }],
      }),
    });
    expect(await api.users.whoPlayed(5, 11)).toEqual([11]);
    expect(await api.users.whoPlayed(5, 12)).toEqual([12]);
    expect(await api.users.whoPlayed(5, 11)).toEqual([11]);
    expect(roblox.calls).toHaveLength(2);
  });

  it('uses the name of an account that has no other', async () => {
    const { api } = setup({
      'users /v1/users': {
        data: [
          { id: 1, name: 'a', displayName: 'A' },
          { id: 2, name: 'b' },
        ],
      },
    });
    expect((await api.users.people([1, 2])).map((person) => [person.name, person.displayName])).toEqual([
      ['a', 'A'],
      ['b', 'b'],
    ]);
  });

  it('reads mutual friends and skips other kinds of insight', async () => {
    const { api, roblox } = setup({
      'apis /profile-insights-api/v1/multiProfileInsights': {
        userInsights: [
          {
            targetUser: 5,
            profileInsights: [
              { friendshipAgeInsight: {}, insightCase: 4 },
              { friendshipAgeInsight: { friendsSinceDateTime: { seconds: 60, nanos: 0 } }, insightCase: 4 },
              {
                mutualFriendInsight: {
                  mutualFriends: {
                    9: { username: 'no display name' },
                    8: { username: 'b', displayName: 'B' },
                    evil: { username: 'c', displayName: 'C' },
                    0: { username: 'd', displayName: 'D' },
                  },
                },
                insightCase: 1,
              },
            ],
          },
          { targetUser: 6, profileInsights: [{ accountCreationDateInsight: { accountCreatedDateTime: { seconds: 5 } } }] },
        ],
      },
    });
    expect(await Promise.all([5, 6, 7].map((id) => api.users.insight(id)))).toEqual([
      { created: null, friendsSince: 60_000, mutual: [{ id: 8, name: 'b', displayName: 'B' }] },
      { created: 5000, friendsSince: null, mutual: [] },
      null,
    ]);
    expect(roblox.calls.map((call) => call.body)).toEqual([{ userIds: [5, 6, 7], rankingStrategy: 'tc_info_boost' }]);
  });

  it('puts whoever owns a community above everybody, also where they have no role of their own', async () => {
    const member = (id: number, userId: number | null, rank: number) => ({
      group: { id, name: 'Club', owner: userId && { userId } },
      role: { name: 'Member', rank },
    });
    const { api } = setup({
      'groups /v1/users/5/groups/roles': { data: [member(1, 5, 1), member(2, 9, 254), member(3, null, 1)] },
    });
    const ranks = (await api.users.communities(5)).map(({ rank }) => rank);
    expect(ranks).toEqual([256, 254, 1]);
  });

  it('reads communities, what somebody owns, and which lists an inventory has', async () => {
    const { api, roblox } = setup({
      'groups /v1/users/5/groups/roles': { data: [{ group: { id: 7, name: 'Club' }, role: { name: 'Member' } }, { group: {} }] },
      'inventory /v1/users/5/items/Bundle/9/is-owned': new Response('true'),
      'inventory /v1/users/5/categories': {
        categories: [
          { displayName: 'Hair', items: [{ id: 41, displayName: 'Hair', type: 'AssetType' }] },
          {
            displayName: 'Accessories',
            items: [
              { id: 8, displayName: 'Head', type: 'AssetType' },
              { id: 42, displayName: 'Face', type: 'AssetType' },
            ],
          },
          { displayName: 'Bundles', items: [{ id: 1, displayName: 'Body Parts', type: 'Bundle' }] },
          { displayName: 'Badges', items: [{ id: 21, displayName: 'Badges', type: 'AssetType' }] },
        ],
      },
      'inventory /v2/users/5/inventory/8': twoPages(
        { assetId: 1, assetName: 'Hat', created: ISO },
        { assetId: 2, assetName: 'Cap', created: ISO },
      ),
      'catalog /v1/users/5/bundles/1': { data: [{ id: 9, name: 'Knight', bundleType: 'BodyParts' }], nextPageCursor: null },
    });
    expect(await api.users.communities(5)).toEqual([{ id: 7, name: 'Club', memberCount: 0, role: 'Member', rank: 0 }]);
    expect(await api.users.owns(5, 'Bundle', 9)).toBe(true);
    expect(await api.users.shelves(5)).toEqual([
      { id: 41, group: 'Hair', name: 'Hair', type: 'Asset' },
      { id: 8, group: 'Accessories', name: 'Head', type: 'Asset' },
      { id: 42, group: 'Accessories', name: 'Face', type: 'Asset' },
      { id: 1, group: 'Bundles', name: 'Body Parts', type: 'Bundle' },
    ]);
    expect(await api.users.inventory(5, { id: 8, type: 'Asset' }, 5)).toEqual({
      data: [
        { assetId: 1, assetName: 'Hat', created: TIME, type: 'Asset' },
        { assetId: 2, assetName: 'Cap', created: TIME, type: 'Asset' },
      ],
      complete: true,
    });
    expect((await api.users.inventory(5, { id: 8, type: 'Asset' }, 1)).complete).toBe(false);
    expect(roblox.to('inventory /v2/users/5/inventory/8')).toHaveLength(2);
    expect(await api.users.inventory(5, { id: 1, type: 'Bundle' }, 5)).toEqual({
      data: [{ assetId: 9, assetName: 'Knight', created: null, type: 'Bundle' }],
      complete: true,
    });
  });

  it('reads only products that are for sale, and one badge', async () => {
    const product = (ProductId: number, extra: object) => ({
      ProductId,
      DisplayName: `p${ProductId}`,
      PriceInRobux: 5,
      IsForSale: true,
      ...extra,
    });
    const { api } = setup({
      'apis /developer-products/v2/universes/9/developerproducts': (call: Call) =>
        call.url.searchParams.has('cursor')
          ? { developerProducts: [product(4, {})], nextPageCursor: '' }
          : {
              developerProducts: [product(1, {}), product(2, { PriceInRobux: null }), product(3, { IsForSale: false })],
              nextPageCursor: 'x',
            },
      'badges /v1/badges/3': {
        id: 3,
        displayName: 'First',
        enabled: true,
        created: ISO,
        statistics: { pastDayAwardedCount: 1, awardedCount: 2, winRatePercentage: 0.5 },
        awardingUniverse: { id: 2, name: 'Tower', rootPlaceId: 4, secret: 1 },
      },
    });
    expect(await api.experiences.products(9)).toEqual({
      data: [
        { id: 1, name: 'p1', price: 5 },
        { id: 4, name: 'p4', price: 5 },
      ],
      complete: true,
    });
    expect(await api.experiences.badge(3)).toMatchObject({ created: TIME, enabled: true, statistics: { awardedCount: 2 } });
    expect((await api.experiences.badge(3)).awardingUniverse).toEqual({ id: 2, name: 'Tower', rootPlaceId: 4 });
  });

  it.each([
    ['is not named, as in the badges of one experience', undefined],
    ['is only half named', { name: 'Tower', rootPlaceId: 4 }],
  ])('reads a badge whose experience %s', async (_, awardingUniverse) => {
    const statistics = { pastDayAwardedCount: 1, awardedCount: 2, winRatePercentage: 0.5 };
    const badge = { id: 3, displayName: 'First', enabled: true, created: ISO, statistics, awardingUniverse };
    const { api } = setup({ 'badges /v1/badges/3': badge });
    expect((await api.experiences.badge(3)).awardingUniverse).toBeNull();
  });

  it('reads the minutes of this week', async () => {
    const { api } = setup({
      'apis /parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe': {
        universeWeeklyScreentimes: [
          { universeId: 1, weeklyMinutes: 200 },
          { universeId: 0, weeklyMinutes: 3 },
        ],
      },
    });
    expect(await api.users.week()).toEqual(new Map([[1, 200]]));
  });

  it('looks up the names of many people where Roblox gives more of them, two hundred at a time', async () => {
    const profile = (userId: number) => ({
      userId,
      names: { username: `u${userId}`, displayName: `U${userId}` },
      isDeleted: false,
    });
    const { api, roblox } = setup({
      'apis /user-profile-api/v1/user/profiles/get-profiles': (call: Call) => ({
        profileDetails: (call.body as { userIds: number[] }).userIds.map((userId) => {
          if (userId === 5) return { userId, names: { username: null, displayName: null } };
          if (userId === 6) return { userId, names: { username: 'only', displayName: null } };
          const lost = { userId, names: { username: 'Account Deleted', displayName: 'Account Deleted' }, isDeleted: true };
          return userId > 200 ? lost : profile(userId);
        }),
      }),
      'users /v1/users': (call: Call) => ({
        data: (call.body as { userIds: number[] }).userIds.map((id) => ({ id, name: `was${id}` })),
      }),
    });
    const people = await api.users.people(Array.from({ length: 350 }, (_, index) => index + 1));
    // Nobody has the number 5.
    expect(people).toHaveLength(349);
    expect(people.slice(3, 5)).toEqual([
      { id: 4, name: 'u4', displayName: 'U4' },
      { id: 6, name: 'only', displayName: 'only' },
    ]);
    // Everybody whose account is deleted keeps the name, and is not somebody called "Account Deleted".
    expect(people.at(-1)).toEqual({ id: 350, name: 'was350', displayName: 'was350' });
    expect(roblox.calls.map((call) => (call.body as { userIds: number[] }).userIds.length)).toEqual([200, 150, 100, 50]);
    expect(roblox.calls[0]?.body).toMatchObject({ fields: ['names.username', 'names.displayName', 'isDeleted'] });
  });

  it('asks once about up to a hundred people', async () => {
    const { api, roblox } = setup({ 'users /v1/users': { data: [{ id: 1, name: 'a' }] } });
    expect(await api.users.names(Array.from({ length: 100 }, (_, index) => index + 1))).toEqual(new Map([[1, 'a']]));
    expect(roblox.calls).toHaveLength(1);
  });
});
