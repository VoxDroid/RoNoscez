import { describe, expect, it, vi } from 'vitest';
import { currentUser } from '../../../src/api/users.ts';
import { h } from '../../../src/core/dom.ts';
import type { Call } from '../../support/roblox.ts';
import { gone, MINUTE, setup } from './harness.ts';

const FOLLOWING = 'friends /v1/user/following-exists';
const COUNT = 'friends /v1/users/5/*/count';
const OUTFITS = 'avatar /v2/avatar/users/5/outfits';
const OUTFIT = 'avatar /v3/outfits/3/details';
const NAMES = 'users /v1/usernames/users';

it('takes the profile link in the header only when it starts with the profile address', () => {
  const link = h('a', { href: '/groups/users/156/profile' });
  document.body.append(h('div', { id: 'header' }, h('div', { class: 'age-bracket-label' }, link)));
  expect(currentUser()).toBeNull();
});

describe('whether somebody follows you', () => {
  it.each([
    [[{ userId: 8, isFollowed: true }], true],
    [[{ userId: 8, isFollowed: false }], false],
    [[{ userId: 9, isFollowed: true }], false],
    [
      [
        { userId: 9, isFollowed: false },
        { userId: 8, isFollowed: true },
      ],
      true,
    ],
    [[{ userId: 8 }], false],
  ])('answering %j means %s', async (followings, expected) => {
    const { api, roblox, asked } = setup({ [FOLLOWING]: { followings } });
    expect(await api.users.follows(8)).toBe(expected);
    expect(asked()).toEqual(['POST https://friends.roblox.com/v1/user/following-exists']);
    expect(roblox.calls[0]?.body).toEqual({ targetUserIds: [8] });
  });
});

describe('the language of the account', () => {
  const LOCALE = 'locale /v1/locales/user-locale';
  it('is the one in its settings, and is asked for anew each time', async () => {
    const { api, asked } = setup({ [LOCALE]: { supportedLocale: { id: 1, locale: 'ru_ru' }, nativeLanguage: null } });
    expect(await api.users.language()).toBe('ru_ru');
    expect(await api.users.language()).toBe('ru_ru');
    expect(asked()).toHaveLength(2);
  });

  it('is an error when Roblox says something else', async () => {
    const { api } = setup({ [LOCALE]: { supportedLocale: null } });
    await expect(api.users.language()).rejects.toMatchObject({ kind: 'shape' });
  });
});

describe('how many friends, followers and followed', () => {
  const numbers: Record<string, number> = { friends: 1, followers: 2, followings: 3 };
  const routes = { [COUNT]: (call: Call) => ({ count: numbers[call.url.pathname.split('/')[4] ?? ''] }) };

  it('asks for each of the three', async () => {
    const { api, asked, wait } = setup(routes);
    expect(await api.users.counts(5)).toEqual({ friends: 1, followers: 2, following: 3 });
    wait(5 * MINUTE - 1);
    await api.users.counts(5);
    expect(asked()).toEqual(
      ['friends', 'followers', 'followings'].map((kind) => `GET https://friends.roblox.com/v1/users/5/${kind}/count`),
    );
    wait(1);
    await api.users.counts(5);
    expect(asked()).toHaveLength(6);
  });
});

describe('saved outfits', () => {
  const outfit = (id: number) => ({ id, name: `O${id}`, more: 1 });

  it('reads every page of the ones that can be edited', async () => {
    const { api, asked, wait } = setup({
      [OUTFITS]: (call: Call) =>
        call.url.searchParams.has('paginationToken')
          ? { data: [outfit(2)], paginationToken: '' }
          : { data: [outfit(1), { id: 9 }], paginationToken: 't' },
    });
    const expected = {
      data: [
        { id: 1, name: 'O1' },
        { id: 2, name: 'O2' },
      ],
      complete: true,
    };
    expect(await api.users.outfits(5)).toEqual(expected);
    const first = 'GET https://avatar.roblox.com/v2/avatar/users/5/outfits?itemsPerPage=50&isEditable=true';
    expect(asked()).toEqual([first, `${first}&paginationToken=t`]);
    wait(5 * MINUTE - 1);
    await api.users.outfits(5);
    expect(asked()).toHaveLength(2);
    wait(1);
    await api.users.outfits(5);
    expect(asked()).toHaveLength(4);
  });

  it('ends without a token, and stops after twenty pages', async () => {
    expect(await setup({ [OUTFITS]: { data: [] } }).api.users.outfits(5)).toEqual({ data: [], complete: true });
    let page = 0;
    const { api, asked } = setup({ [OUTFITS]: () => ({ data: [outfit(++page)], paginationToken: `t${page}` }) });
    expect((await api.users.outfits(5)).complete).toBe(false);
    expect(asked()).toHaveLength(20);
  });

  it('reads what is in one, and skips odd things', async () => {
    const hat = { id: 1, name: 'Hat', assetType: { name: 'Hat' } };
    const { api, asked, wait } = setup({ [OUTFIT]: { assets: [hat, { id: 2, name: 'x' }] } });
    expect(await api.users.outfit(3)).toEqual([hat]);
    wait(5 * MINUTE - 1);
    await api.users.outfit(3);
    expect(asked()).toEqual(['GET https://avatar.roblox.com/v3/outfits/3/details']);
    wait(1);
    await api.users.outfit(3);
    expect(asked()).toHaveLength(2);
  });
});

describe('somebody by name', () => {
  it('asks for that name, banned or not', async () => {
    const person = { id: 1, name: 'ann', displayName: 'Ann' };
    const { api, roblox, asked } = setup({ [NAMES]: { data: [{ ...person, requestedUsername: 'ann' }] } });
    expect(await api.users.byName('ann')).toEqual(person);
    expect(asked()).toEqual(['POST https://users.roblox.com/v1/usernames/users']);
    expect(roblox.calls[0]?.body).toEqual({ usernames: ['ann'], excludeBannedUsers: false });
  });

  it.each([
    ['nobody has', []],
    ['comes back half', [{ id: 1, name: 'ann' }]],
  ])('is null for a name that %s', async (_, data) => {
    expect(await setup({ [NAMES]: { data } }).api.users.byName('ann')).toBeNull();
  });
});

describe('how long it is kept, where no other test says', () => {
  const later = async (route: string, body: unknown, keptFor: number, ask: (api: ReturnType<typeof setup>['api']) => unknown) => {
    const { api, asked, wait } = setup({ [route]: body });
    await ask(api);
    wait(keptFor - 1);
    await ask(api);
    expect(asked()).toHaveLength(1);
    wait(1);
    await ask(api);
    expect(asked()).toHaveLength(2);
  };

  it('whether two are friends: a minute', () =>
    later('friends /v1/users/5/friends/statuses', { data: [] }, MINUTE, (api) => api.users.isFriend(5, 8)));

  it('who played an experience: five minutes', () =>
    later('friends /v1/users/5/friendsWhoPlayed', { data: [] }, 5 * MINUTE, (api) => api.users.whoPlayed(5, 1)));
});

it('asks whether two are friends about that one person', async () => {
  const { api, asked } = setup({
    'friends /v1/users/5/friends/statuses': {
      data: [
        { id: 9, status: 'NotFriends' },
        { id: 8, status: 'Friends' },
      ],
    },
  });
  expect(await api.users.isFriend(5, 8)).toBe(true);
  expect(asked()).toEqual(['GET https://friends.roblox.com/v1/users/5/friends/statuses?userIds=8']);
});

it('stops a friends list after thirty pages', async () => {
  let page = 0;
  const { api, asked } = setup({
    'friends /v1/users/5/friends/find': () => ({ PageItems: [{ id: ++page }], NextCursor: `p${page}` }),
  });
  expect(await api.users.friends(5)).toHaveLength(30);
  expect(asked()).toHaveLength(30);
});

it('does not take a game from a friend without a place', async () => {
  const { api } = setup({
    'friends /v1/users/5/friends/online': { data: [{ id: 1, userPresence: { rootPlaceId: null } }] },
  });
  expect(await api.users.online(5)).toEqual([{ id: 1, placeId: null, game: null }]);
});

it('asks nothing for somebody who has left', async () => {
  const { api, asked } = setup({});
  const signal = gone();
  const all = [
    api.users.follows(8, signal),
    api.users.language(signal),
    api.users.counts(5, signal),
    api.users.outfits(5, signal),
    api.users.outfit(3, signal),
    api.users.byName('a', signal),
    api.users.isFriend(5, 8, signal),
    api.users.whoPlayed(5, 1, signal),
    api.users.online(5, signal),
  ];
  for (const one of all) await expect(one).rejects.toMatchObject({ name: 'AbortError' });
  expect(asked()).toEqual([]);
});

it('remembers what Roblox tells about somebody for five minutes', async () => {
  vi.useFakeTimers();
  const route = 'apis /profile-insights-api/v1/multiProfileInsights';
  const { api, asked } = setup({ [route]: { userInsights: [{ targetUser: 5, profileInsights: [] }] } });
  const ask = async () => {
    const answer = api.users.insight(5);
    await vi.advanceTimersByTimeAsync(20);
    return answer;
  };
  expect(await ask()).toEqual({ created: null, friendsSince: null, mutual: [] });
  await vi.advanceTimersByTimeAsync(5 * MINUTE - 100);
  await ask();
  expect(asked()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(100);
  await ask();
  expect(asked()).toHaveLength(2);
});

it('asks where people are a hundred at a time, and skips what it cannot read', async () => {
  const { api, roblox } = setup({
    'presence /v1/presence/users': (call: Call) => ({
      userPresences: [
        ...(call.body as { userIds: number[] }).userIds.map((userId) => ({ userId, userPresenceType: 0 })),
        { userId: 'x' },
      ],
    }),
  });
  const people = await api.users.presences(Array.from({ length: 101 }, (_, index) => index + 1));
  expect(people).toHaveLength(101);
  expect(people[0]).toEqual({
    userId: 1,
    userPresenceType: 0,
    lastLocation: '',
    placeId: null,
    rootPlaceId: null,
    gameId: null,
    universeId: null,
  });
  expect(roblox.calls.map((call) => (call.body as { userIds: number[] }).userIds.length)).toEqual([100, 1]);
  expect(await api.users.presences([])).toEqual([]);
});

it('reads the requests that wait for an answer, and skips what is odd about them', async () => {
  const sentAt = '2026-01-02T03:04:05Z';
  const { api, asked } = setup({
    'friends /v1/my/friends/requests': {
      data: [
        {
          id: 1,
          friendRequest: { sentAt, originSourceType: 'UserProfile', sourceUniverseId: 9 },
          mutualFriendsList: ['Ann', 'Bo'],
        },
        { id: 2, friendRequest: { sentAt, originSourceType: 'QrCode' } },
        { id: 3, friendRequest: { sentAt: 'soon' } },
        { id: -1, friendRequest: { sentAt } },
      ],
      nextPageCursor: 'more',
    },
  });
  const sent = Date.parse(sentAt);
  expect(await api.users.requests(null)).toEqual({
    data: [
      { id: 1, sent, origin: 'UserProfile', universe: 9, mutual: 2 },
      { id: 2, sent, origin: null, universe: null, mutual: 0 },
    ],
    next: 'more',
  });
  await api.users.requests('more');
  expect(asked()).toEqual([
    'GET https://friends.roblox.com/v1/my/friends/requests?limit=100',
    'GET https://friends.roblox.com/v1/my/friends/requests?limit=100&cursor=more',
  ]);
});
