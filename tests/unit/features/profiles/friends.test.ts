import { describe, expect, it, vi } from 'vitest';
import { type Friend, sortFriends } from '../../../../src/features/profiles/friends.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';

const WHERE = 'https://www.roblox.com/users/friends';
const INSIGHTS = 'apis /profile-insights-api/v1/multiProfileInsights';
const seconds = (date: string) => ({ seconds: Date.parse(date) / 1000 });
const since = (date: string) => ({ friendshipAgeInsight: { friendsSinceDateTime: seconds(date) } });
const made = (date: string) => ({ accountCreationDateInsight: { accountCreatedDateTime: seconds(date) } });
const mutual = { mutualFriendInsight: { mutualFriends: { 5: { username: 'x', displayName: 'X' } } } };
const ROUTES = {
  'friends /v1/users/7/friends/find': { PageItems: [1, 2, 3, 4].map((id) => ({ id })) },
  'friends /v1/users/7/friends/online': {
    data: [{ id: 2, userPresence: { lastLocation: 'Tower', rootPlaceId: 50 } }, { id: 3 }],
  },
  'users /v1/users': {
    data: [
      { id: 1, name: 'dora', displayName: 'Dora' },
      { id: 2, name: 'carl', displayName: 'Carl' },
      { id: 3, name: 'bob', displayName: 'Bob' },
      { id: 4, name: 'ann', displayName: 'Ann' },
    ],
  },
  [INSIGHTS]: {
    userInsights: [
      { targetUser: 1, profileInsights: [since('2020-01-02T12:00:00Z'), made('2019-01-02T12:00:00Z'), mutual] },
      { targetUser: 2, profileInsights: [since('2024-01-02T12:00:00Z'), made('2023-01-02T12:00:00Z')] },
      { targetUser: 3, profileInsights: [since('2022-01-02T12:00:00Z'), made('2008-01-02T12:00:00Z')] },
    ],
  },
};

async function open(where = WHERE, routes = {}, me = 7) {
  if (me) signIn(me);
  page('<div id="friends-web-app"></div>');
  return run('friendList', where, { ...ROUTES, ...routes });
}
const names = () => $$('dialog .rn-row-text a').map(textOf);
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('all friends', () => {
  it('shows who is there, when the others last were, and since when you are friends', async () => {
    await chrome.storage.local.set({ seen: { userId: 7, at: 1, people: { '7:1': { at: Date.now() - 3 * 3_600_000 } } } });
    const { roblox, errors } = await open();
    await vi.waitFor(() => byName('All friends'));
    expect(roblox.calls).toHaveLength(0);
    byName('All friends').click();
    await vi.waitFor(() => expect(names()).toEqual(['Bob', 'Carl', 'Dora', 'Ann']));
    expect($$('dialog .rn-row-side').map(textOf)).toEqual([
      'Online nowFriends since Jan 2, 2022',
      'TowerFriends since Jan 2, 2024',
      'Last online 3 hours agoFriends since Jan 2, 2020',
      '',
    ]);
    expect(errors).toEqual([]);
  });

  it('searches, filters and sorts', async () => {
    await open();
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    choose('Sort', 'newest');
    expect(names()).toEqual(['Carl', 'Bob', 'Dora', 'Ann']);
    choose('Filter', 'online');
    expect(names()).toEqual(['Carl', 'Bob']);
    choose('Filter', 'playing');
    expect(names()).toEqual(['Carl']);
    choose('Filter', 'mutual');
    expect(names()).toEqual(['Dora']);
    choose('Filter', 'all');
    const input = byName<HTMLInputElement>('Search friends');
    input.value = 'BO';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(names()).toEqual(['Bob']));
    input.value = 'nobody';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing matches your search.'));
  });

  it('says when an account was made while it sorts by that', async () => {
    await open();
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    choose('Sort', 'account');
    expect(names()).toEqual(['Carl', 'Dora', 'Bob', 'Ann']);
    expect($$('dialog .rn-row-side').map(textOf)).toEqual([
      'TowerJoined Jan 2, 2023',
      'Joined Jan 2, 2019',
      'Online nowJoined Jan 2, 2008',
      '',
    ]);
  });

  it('works without the dates', async () => {
    await open(WHERE, { [INSIGHTS]: undefined });
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toEqual(['Bob', 'Carl', 'Ann', 'Dora']));
    choose('Filter', 'mutual');
    expect(names()).toEqual([]);
  });

  it('stops asking when it is closed', async () => {
    const { roblox } = await open();
    await vi.waitFor(() => byName('All friends').click());
    byName('Close', $('dialog')).click();
    await settle();
    expect(roblox.to('users /v1/users')).toHaveLength(0);
  });

  it.each([
    ['signed out', WHERE, 0],
    ['on the list of somebody else', 'https://www.roblox.com/users/8/friends', 7],
  ])('is not there %s', async (_, where, me) => {
    await open(where, {}, me);
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });

  it('is there on your own list by number', async () => {
    await open('https://www.roblox.com/users/7/friends');
    await vi.waitFor(() => byName('All friends'));
  });
});

describe('sorting friends', () => {
  const friend = (displayName: string, friendsSince: number | null, created = friendsSince): Friend => ({
    id: 1,
    name: displayName,
    displayName,
    now: null,
    seen: null,
    insight: friendsSince || created ? { friendsSince, created, mutual: [] } : null,
  });
  const list = [friend('D', null), friend('C', 30, 1), friend('B', 10, 3), friend('A', null), friend('E', 10, 2)];
  const sorted = (sort: Parameters<typeof sortFriends>[1]) =>
    sortFriends(list, sort)
      .map(({ name }) => name)
      .join('');

  it('puts those without a date last in both directions, and goes by name among equals', () => {
    expect(sorted('newest')).toBe('CBEAD');
    expect(sorted('oldest')).toBe('BECAD');
    expect(sorted('account')).toBe('BECAD');
    expect(sorted('name')).toBe('ABCDE');
    expect(sorted('online')).toBe('ABCDE');
  });
});
