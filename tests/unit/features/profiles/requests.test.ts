import { beforeEach, describe, expect, it, vi } from 'vitest';
import { $, $$, choose, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/users/friends#!/friend-requests';
const INSIGHTS = 'apis /profile-insights-api/v1/multiProfileInsights';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const at = (date: string) => ({ accountCreationDateInsight: { accountCreatedDateTime: { seconds: Date.parse(date) / 1000 } } });
const mutual = { mutualFriendInsight: { mutualFriends: { 5: { username: 'ann', displayName: 'Ann' } } } };

const card = (id: number | string, caption = '<div class="avatar-card-caption"></div>') =>
  `<li class="avatar-card" id="${id}">${caption}<button class="accept-friend">Accept</button></li>`;
const lines = () => $$('.rn-request').map(textOf);
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('friend requests', () => {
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
    expect($('.rn-request span').title).toContain('7 years ago');
    expect(roblox.calls).toHaveLength(1);
    expect(errors).toEqual([]);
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
    await run('friendRequests', WHERE, { [INSIGHTS]: { userInsights: [] }, 'users /v1/users/1': user });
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

  it('leaves out who does not fit the filter, and nobody it knows nothing about', async () => {
    page(`<ul>${card(1)}${card(2)}${card(3)}</ul>`);
    const { stop } = await run('friendRequests', WHERE, {
      [INSIGHTS]: {
        userInsights: [
          { targetUser: 1, profileInsights: [at('2019-03-02T12:00:00Z')] },
          { targetUser: 2, profileInsights: [at('2026-06-12T12:00:00Z'), mutual] },
        ],
      },
    });
    const visible = () => $$('li:not([data-rn-out])').map((item) => item.id);
    await vi.waitFor(() => expect(lines()).toHaveLength(2));
    expect($$('.rn-request-filter')).toHaveLength(1);
    expect($('ul').previousElementSibling).toBe($('.rn-request-filter'));
    choose('Filter', 'mutual');
    expect(visible()).toEqual(['2', '3']);
    expect(textOf($('.rn-request-filter [role=status]'))).toBe('1 left out on this page');
    choose('Filter', 'all');
    expect(textOf($('.rn-request-filter [role=status]'))).toBe('');
    choose('Filter', 'old');
    expect(visible()).toEqual(['1', '3']);
    // Somebody else in the same card is not left out for who was there before.
    $('li').id = '4';
    choose('Filter', 'mutual');
    await vi.waitFor(() => expect(visible()).toEqual(['4', '2', '3']));
    stop();
    expect($$('[data-rn-out], .rn')).toHaveLength(0);
  });
});
