import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moment } from '../../../../src/core/format.ts';
import { type Sender, sortRequests } from '../../../../src/features/profiles/requests.ts';
import { $, $$, byName, choose, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/users/friends#!/friend-requests';
const INSIGHTS = 'apis /profile-insights-api/v1/multiProfileInsights';
const REQUESTS = 'friends /v1/my/friends/requests';
const NAMES = 'users /v1/users';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const at = (date: string) => ({ accountCreationDateInsight: { accountCreatedDateTime: { seconds: Date.parse(date) / 1000 } } });
const mutual = { mutualFriendInsight: { mutualFriends: { 5: { username: 'ann', displayName: 'Ann' } } } };

const card = (id: number | string, caption = '<div class="avatar-card-caption"></div>') =>
  `<li class="avatar-card" id="${id}">${caption}<button class="accept-friend">Accept</button></li>`;
const lines = () => $$('li .rn-stranger').map(textOf);
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

/** A request as Roblox answers, without any name. */
const request = (id: number, sentAt: string, origin = 'InGame', mutuals: string[] = []) => ({
  id,
  friendRequest: { sentAt, senderId: id, originSourceType: origin, sourceUniverseId: origin === 'InGame' ? 5 : null },
  mutualFriendsList: mutuals,
});
const waiting = (...data: unknown[]) => ({ data, nextPageCursor: null });
const people = ({ body }: { body: { userIds: number[] } }) => ({
  data: body.userIds.map((id) => ({ id, name: `user${id}`, displayName: `Person ${id}` })),
});
const insights =
  (dates: Record<number, string>) =>
  ({ body }: { body: { userIds: number[] } }) => ({
    userInsights: body.userIds.flatMap((id) => (dates[id] ? [{ targetUser: id, profileInsights: [at(dates[id])] }] : [])),
  });
const rows = () => $$('.rn-request-filter article').map((row) => $$('a, p, .rn-stranger > *', row).map(textOf));
const names = () => $$('.rn-request-filter article a').map(textOf);
const note = () => $$('.rn-request-filter .rn-note').map(textOf);
const own = () => $('.rn-request-filter').classList.contains('rn-own-list');

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('where a request was sent', () => {
  const tower = {
    id: 5,
    rootPlaceId: 50,
    name: 'Tower',
    creator: { id: 3, name: 'Maker', type: 'User' },
    playing: 1,
    visits: 1,
    maxPlayers: 1,
    created: '2025-01-01T00:00:00Z',
    updated: '2025-01-01T00:00:00Z',
  };

  it.each([
    ['is named with a link', { data: [tower] }, ['Person 1', 'Tower']],
    ['is left out when Roblox does not know it', { data: [] }, ['Person 1']],
    ['is left out when Roblox does not answer', status(400), ['Person 1']],
  ])('%s in the list of our own', async (_, games, expected) => {
    page(`<ul>${card(1)}</ul>`);
    const { errors } = await run('friendRequests', WHERE, {
      [REQUESTS]: waiting(request(1, '2026-06-14T12:00:00Z')),
      [NAMES]: people,
      [INSIGHTS]: insights({ 1: '2019-03-02T12:00:00Z' }),
      'games /v1/games': games,
    });
    await vi.waitFor(() => expect($$('.rn-request-filter')).toHaveLength(1));
    choose('Filter', 'week');
    await vi.waitFor(() => expect(names().length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(names()).toEqual(expected));
    if (expected.length > 1) expect($$('.rn-request-filter article a')[1]?.getAttribute('href')).toBe('/games/50/experience');
    expect(errors).toEqual([]);
  });
});

describe('friend requests', () => {
  it('says each new count in the same place, so that it is read out, and nothing on the list of Roblox', async () => {
    page(`<ul>${card(1)}</ul>`);
    await run('friendRequests', WHERE, {
      [REQUESTS]: waiting(request(1, '2026-06-14T12:00:00Z'), request(2, '2024-06-14T12:00:00Z')),
      [NAMES]: people,
    });
    await vi.waitFor(() => expect($$('.rn-request-filter')).toHaveLength(1));
    const count = $('.rn-request-filter [role=status].rn-note');
    expect(textOf(count)).toBe('');
    choose('Filter', 'week');
    await vi.waitFor(() => expect(textOf(count)).toBe('1 of 2 requests'));
    choose('Filter', 'year');
    await vi.waitFor(() => expect(names()).toEqual(['Person 2']));
    expect($$('.rn-request-filter [role=status].rn-note')).toEqual([count]);
    choose('Filter', 'all');
    expect(textOf(count)).toBe('');
  });

  it('says how old each account is and whom you both know, with one question', async () => {
    page(`<ul>${card(1)}${card(2)}</ul>`);
    const { roblox, errors } = await run('friendRequests', WHERE, {
      [INSIGHTS]: {
        userInsights: [
          { targetUser: 1, profileInsights: [at('2019-03-02T12:00:00Z'), mutual] },
          { targetUser: 2, profileInsights: [at('2026-06-12T12:00:00Z')] },
        ],
      },
    });
    await vi.waitFor(() => expect(lines()).toEqual(['Joined Mar 2, 20191 mutual friend', 'New account, made 3 days ago']));
    expect($$('.rn-warn')).toHaveLength(1);
    expect($('li .rn-stranger span').title).toContain('7 years ago');
    expect(roblox.to(INSIGHTS)).toHaveLength(1);
    expect(roblox.to(REQUESTS)).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('says when each request was sent, and how it came where Roblox does not', async () => {
    const cards = [1, 2, 3, 4, 5, 6];
    page(`<ul>${cards.map((id) => card(id)).join('')}</ul>`);
    const origins = ['InGame', 'UserProfile', 'PlayerSearch', 'FriendRecommendations', 'UserCommunities', 'QrCode'];
    const { roblox } = await run('friendRequests', WHERE, {
      [INSIGHTS]: insights(Object.fromEntries(cards.map((id) => [id, '2019-03-02T12:00:00Z']))),
      [REQUESTS]: waiting(...origins.map((origin, index) => request(index + 1, '2026-03-10T12:00:00Z', origin))),
    });
    await vi.waitFor(() =>
      expect(lines()).toEqual(
        ['', 'From your profile', 'From search', 'Suggested by Roblox', 'From a community', ''].map(
          (words) => `Joined Mar 2, 2019Sent 3 months ago${words}`,
        ),
      ),
    );
    expect($$('li .rn-stranger > span')[1]?.title).toBe(moment(Date.parse('2026-03-10T12:00:00Z')));
    expect(roblox.to(REQUESTS)).toHaveLength(1);
    expect(roblox.to(REQUESTS)[0]?.url.searchParams.get('limit')).toBe('100');
  });

  it('reads on only as far as it takes to find who is on the page', async () => {
    page(card(2));
    const { roblox } = await run('friendRequests', WHERE, {
      [INSIGHTS]: insights({}),
      [REQUESTS]: ({ url }: { url: URL }) => {
        const at = Number(url.searchParams.get('cursor') ?? 1);
        return { data: [request(at, '2026-06-14T12:00:00Z')], nextPageCursor: String(at + 1) };
      },
    });
    // Also when nothing is known about the account itself.
    await vi.waitFor(() => expect(lines()).toEqual(['Sent yesterday']));
    expect(roblox.to(REQUESTS)).toHaveLength(2);
  });

  it('never says something about the wrong person when Roblox uses a card again', async () => {
    page(card(1));
    let release: (answer: unknown) => void = () => undefined;
    const answer = (id: number, date: string) => ({ userInsights: [{ targetUser: id, profileInsights: [at(date)] }] });
    await run('friendRequests', WHERE, {
      [INSIGHTS]: ({ body }: { body: { userIds: number[] } }) => {
        const [id = 0] = body.userIds;
        if (id !== 2) return answer(id, id === 1 ? '2015-01-02T12:00:00Z' : '2018-01-02T12:00:00Z');
        return new Promise((resolve) => {
          release = resolve;
        });
      },
    });
    await vi.waitFor(() => expect(lines()).toEqual(['Joined Jan 2, 2015']));
    // The next page: the old line goes at once, not only when the answer is there.
    $('li').id = '2';
    await vi.waitFor(() => expect(lines()).toEqual([]));
    $('li').id = '3';
    await vi.waitFor(() => expect(lines()).toEqual(['Joined Jan 2, 2018']));
    release(answer(2, '2016-01-02T12:00:00Z'));
    await settle();
    expect(lines()).toEqual(['Joined Jan 2, 2018']);
  });

  it('asks for the profile when Roblox has nothing to say about somebody', async () => {
    page(card(1));
    const user = { id: 1, name: 'a', displayName: 'A', created: '2020-01-02T12:00:00Z' };
    await run('friendRequests', WHERE, { [INSIGHTS]: { userInsights: [] }, 'users /v1/users/1': user, [REQUESTS]: status(500) });
    await vi.waitFor(() => expect(lines()).toEqual(['Joined Jan 2, 2020']));
  });

  it('says nothing when Roblox is busy, or the card is not a request', async () => {
    page(`${card(1)}${card('x')}${card(2, '')}<li class="avatar-card" id="3"></li>`);
    const { roblox, errors } = await run('friendRequests', WHERE, { [INSIGHTS]: status(429), 'users /v1/users/1': status(429) });
    await vi.waitFor(() => expect(roblox.to('users /v1/users/1').length).toBeGreaterThan(0));
    await settle();
    expect(lines()).toEqual([]);
    expect(roblox.to(INSIGHTS)[0]?.body).toMatchObject({ userIds: [1] });
    expect(errors).toEqual([]);
  });

  it('reports what is not the fault of Roblox', async () => {
    page('<div id="list"></div>');
    const { api, errors } = await run('friendRequests', WHERE);
    vi.spyOn(api.users, 'insight').mockRejectedValue(new Error('ours'));
    $('#list').innerHTML = card(1);
    await vi.waitFor(() => expect(errors).toMatchObject([{ message: 'ours' }]));
  });

  it('adds nothing once it is off', async () => {
    page(card(1));
    const { stop, roblox } = await run('friendRequests', WHERE, {
      [INSIGHTS]: { userInsights: [{ targetUser: 1, profileInsights: [at('2019-03-02T12:00:00Z')] }] },
    });
    stop();
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    await settle();
    expect(lines()).toEqual([]);
  });

  const EVERY = {
    [REQUESTS]: waiting(
      request(1, '2026-06-12T12:00:00Z', 'UserProfile'),
      request(2, '2024-01-05T12:00:00Z', 'InGame', ['Ann']),
      request(3, '2026-03-01T12:00:00Z', 'PlayerSearch'),
    ),
    [NAMES]: people,
    [INSIGHTS]: insights({ 1: '2019-03-02T12:00:00Z', 2: '2026-06-01T12:00:00Z' }),
    'thumbnails /v1/batch': { data: [] },
  };

  async function cards(routes: Record<string, unknown> = EVERY) {
    page(`<div><ul class="avatar-cards">${card(1)}</ul><div class="pager-holder"></div></div>`);
    const running = await run('friendRequests', WHERE, routes);
    await vi.waitFor(() => expect($$('.rn-request-filter')).toHaveLength(1));
    return running;
  }

  it('goes through all requests for a filter, in a list of its own instead of the page of Roblox', async () => {
    const { roblox, errors } = await cards();
    await settle();
    expect($('ul.avatar-cards').previousElementSibling).toBe($('.rn-request-filter'));
    expect(own()).toBe(false);
    expect(roblox.to(NAMES)).toHaveLength(0);
    choose('Filter', 'mutual');
    expect(own()).toBe(true);
    await vi.waitFor(() => expect(names()).toEqual(['Person 2']));
    expect(note()).toEqual(['1 of 3 requests']);
    expect(rows()).toEqual([['Person 2', '@user2', 'New account, made 2 weeks ago', '1 mutual friend', 'Sent 2 years ago']]);
    expect($('.rn-request-filter article a').getAttribute('href')).toBe('/users/2/profile');
    // Somebody whose account has no known age is not taken for a new one.
    choose('Filter', 'old');
    await vi.waitFor(() => expect(names()).toEqual(['Person 1', 'Person 3']));
    expect(rows()[1]).toEqual(['Person 3', '@user3', 'Sent 3 months ago', 'From search']);
    choose('Filter', 'week');
    await vi.waitFor(() => expect(names()).toEqual(['Person 1']));
    choose('Filter', 'year');
    await vi.waitFor(() => expect(names()).toEqual(['Person 2']));
    // Nothing is read again while the list is there.
    expect(roblox.to(NAMES)).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('sorts all requests, and gives the cards of Roblox back with "All requests"', async () => {
    const { roblox } = await cards();
    choose('Sort by', 'newest');
    await vi.waitFor(() => expect(names()).toEqual(['Person 1', 'Person 3', 'Person 2']));
    choose('Sort by', 'oldest');
    await vi.waitFor(() => expect(names()).toEqual(['Person 2', 'Person 3', 'Person 1']));
    choose('Sort by', 'original');
    expect(own()).toBe(false);
    expect($$('.rn-request-filter article')).toEqual([]);
    choose('Sort by', 'newest');
    choose('Filter', 'week');
    await vi.waitFor(() => expect(names()).toEqual(['Person 1']));
    choose('Filter', 'all');
    expect(own()).toBe(false);
    expect($$('.rn-request-filter article')).toEqual([]);
    expect(byName<HTMLSelectElement>('Sort by').value).toBe('original');
    // It is read anew, because requests may have been answered.
    const before = roblox.to(NAMES).length;
    choose('Filter', 'mutual');
    await vi.waitFor(() => expect(names()).toEqual(['Person 2']));
    expect(roblox.to(NAMES).length).toBeGreaterThanOrEqual(before);
  });

  it('says so when nothing fits', async () => {
    await cards({ ...EVERY, [REQUESTS]: waiting(request(1, '2026-06-12T12:00:00Z')) });
    choose('Filter', 'year');
    await vi.waitFor(() => expect(textOf($('.rn-request-filter .rn-empty'))).toBe('Nothing matches your search.'));
    expect(note()).toEqual(['0 of 1 request']);
  });

  it('stops after ten answers, says so, and counts nobody twice', async () => {
    let asked = 0;
    const { roblox } = await cards({
      ...EVERY,
      [REQUESTS]: ({ url }: { url: URL }) => {
        const at = Number(url.searchParams.get('cursor') ?? 0);
        asked++;
        // The first one is found at once, for the card. Every page repeats somebody, and one has no name.
        return {
          data: [request(1, '2026-06-12T12:00:00Z'), request(at + 2, '2026-06-12T12:00:00Z')],
          nextPageCursor: `${at + 1}`,
        };
      },
      [NAMES]: ({ body }: { body: { userIds: number[] } }) => ({
        data: people({ body }).data.filter((person) => person.id !== 3),
      }),
    });
    await settle();
    choose('Sort by', 'oldest');
    await vi.waitFor(() => expect(names()).toHaveLength(10));
    expect(note()).toEqual(['10 of 10 requests', 'Only the first 10 requests were read.']);
    // Nine more than what the card needed, which came out of the cache.
    expect(asked).toBe(10);
    expect(roblox.to(REQUESTS)).toHaveLength(10);
  });

  it('says what went wrong and tries again', async () => {
    let broken = true;
    const { roblox } = await cards({
      ...EVERY,
      [REQUESTS]: () => (broken ? status(500) : waiting(request(1, '2026-06-12T12:00:00Z'))),
    });
    await settle();
    choose('Filter', 'week');
    await vi.waitFor(() => expect($$('.rn-request-filter [role=alert]')).toHaveLength(1));
    broken = false;
    byName('Try again').click();
    await vi.waitFor(() => expect(names()).toEqual(['Person 1']));
    expect(roblox.to(NAMES)).toHaveLength(1);
  });

  it('stops reading when "All requests" is chosen meanwhile', async () => {
    let release: (answer: unknown) => void = () => undefined;
    let held = false;
    const { roblox, errors } = await cards({
      ...EVERY,
      [REQUESTS]: ({ url }: { url: URL }) => {
        if (!url.searchParams.get('cursor')) return { data: [request(1, '2026-06-12T12:00:00Z')], nextPageCursor: 'more' };
        held = true;
        return new Promise((resolve) => {
          release = resolve;
        });
      },
    });
    await settle();
    choose('Filter', 'week');
    await vi.waitFor(() => expect(held).toBe(true));
    expect($$('.rn-request-filter [aria-busy=true]')).toHaveLength(1);
    choose('Filter', 'all');
    release({ data: [], nextPageCursor: 'again' });
    await settle();
    expect($$('.rn-request-filter article, .rn-request-filter .rn-skeleton')).toEqual([]);
    expect(roblox.to(REQUESTS)).toHaveLength(2);
    expect(errors).toEqual([]);
  });

  it('keeps the list when Roblox draws the tab again, and takes it all away when turned off', async () => {
    const { stop, roblox } = await cards();
    choose('Filter', 'mutual');
    await vi.waitFor(() => expect(names()).toEqual(['Person 2']));
    $('.pager-holder').parentElement?.remove();
    page(`<div><ul class="avatar-cards">${card(2)}</ul></div>`);
    await vi.waitFor(() => expect($('ul.avatar-cards').previousElementSibling).toBe($('.rn-request-filter')));
    expect(names()).toEqual(['Person 2']);
    expect(roblox.to(NAMES)).toHaveLength(1);
    stop();
    expect($$('.rn')).toHaveLength(0);
  });
});

describe('sortRequests', () => {
  const list = [{ sent: 2 }, { sent: 3 }, { sent: 1 }] as Sender[];
  const times = (senders: Sender[]) => senders.map((sender) => sender.sent);

  it.each([
    ['original', [2, 3, 1]],
    ['newest', [3, 2, 1]],
    ['oldest', [1, 2, 3]],
  ] as const)('sorts %s', (order, expected) => {
    expect(times(sortRequests(list, order))).toEqual(expected);
    expect(times(list)).toEqual([2, 3, 1]);
  });
});
