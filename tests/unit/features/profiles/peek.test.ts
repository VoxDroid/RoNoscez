import { beforeEach, describe, expect, it, vi } from 'vitest';
import { personAt } from '../../../../src/features/profiles/peek.ts';
import { PAUSE } from '../../../../src/ui/peek.ts';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { hover } from '../home/fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const INSIGHTS = 'apis /profile-insights-api/v1/multiProfileInsights';
const ROUTES = {
  'users /v1/users/9': { id: 9, name: 'ann', displayName: 'Ann', created: '2020-01-02T12:00:00Z' },
  'friends /v1/users/9/friends/count': { count: 12 },
  'friends /v1/users/9/followers/count': { count: 2_700_000 },
  'friends /v1/users/9/followings/count': { count: 3 },
};
const LINK = '<a id="ann" href="/users/9/profile"><b>Ann</b></a>';
const rest = () => vi.advanceTimersByTimeAsync(PAUSE + 100);
const read = () => $$('.rn-peek .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))].join(': '));

beforeEach(() => {
  vi.useFakeTimers();
});

describe('the person behind a link', () => {
  it('is found from anything inside of it', () => {
    page(LINK);
    expect(personAt($('b'))).toEqual({ link: $('#ann'), id: 9 });
  });

  it.each([
    ['another page of somebody', '<a class="x" href="/users/9/friends">x</a>'],
    ['no number', '<a class="x" href="/users/profile">x</a>'],
    ['nobody', '<a class="x" href="/users/0/profile">x</a>'],
    ['the menu', '<div class="left-nav"><a class="x" href="/users/9/profile">x</a></div>'],
    ['no link', '<p class="x">x</p>'],
  ])('is nobody for %s', (_, html) => {
    page(html);
    expect(personAt($('.x'))).toBeNull();
  });

  it('is nobody outside of elements', () => {
    expect(personAt(document)).toBeNull();
  });
});

describe('peeking at people', () => {
  it('shows who it is, and what you share', async () => {
    signIn();
    page(LINK);
    const since = { friendshipAgeInsight: { friendsSinceDateTime: { seconds: Date.parse('2024-05-06T12:00:00Z') / 1000 } } };
    const mutual = { mutualFriendInsight: { mutualFriends: { 5: { username: 'bob', displayName: 'Bob' } } } };
    const { errors } = await run('personPeek', HOME, {
      ...ROUTES,
      [INSIGHTS]: { userInsights: [{ targetUser: 9, profileInsights: [since, mutual] }] },
    });
    hover($('#ann'));
    await rest();
    expect(textOf($('.rn-peek-person'))).toBe('Ann@ann');
    expect(read()).toEqual([
      'Joined: Jan 2, 2020',
      'Friends: 12',
      'Followers: 2.7M',
      'Mutual friends: 1',
      'Friends since: May 6, 2024',
    ]);
    expect(errors).toEqual([]);
  });

  it('leaves out what is not shared, and what Roblox does not say', async () => {
    signIn();
    page(LINK);
    await run('personPeek', HOME, ROUTES);
    hover($('#ann'));
    await rest();
    expect(read()).toHaveLength(3);
  });

  it('does not ask what is shared when signed out', async () => {
    page(LINK);
    const { roblox } = await run('personPeek', HOME, ROUTES);
    hover($('#ann'));
    await rest();
    expect(read()).toHaveLength(3);
    expect(roblox.to(INSIGHTS)).toHaveLength(0);
  });
});
