import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moment } from '../../../../src/core/format.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { FakeIntersections } from '../../../support/setup.ts';

const WHERE = 'https://www.roblox.com/search/users?keyword=ann';
const INSIGHTS = 'apis /profile-insights-api/v1/multiProfileInsights';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const at = (date: string) => ({ accountCreationDateInsight: { accountCreatedDateTime: { seconds: Date.parse(date) / 1000 } } });
const mutual = { mutualFriendInsight: { mutualFriends: { 5: { username: 'bo', displayName: 'Bo' } } } };

/** A result as Roblox builds it. */
const card = (id: number, caption = true) => `<article class="player-search-card">
  <div class="${caption ? 'player-search-card-caption' : 'other'}">
    <a class="player-search-profile-link" href="https://www.roblox.com/users/${id}/profile?friendshipSourceType=PlayerSearch">Ann</a>
  </div></article>`;
const grid = (...cards: string[]) => `<div class="player-search-results-grid">${cards.join('')}</div>`;
const lines = () => $$('.rn-stranger').map(textOf);
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const dated =
  (dates: Record<number, string>) =>
  ({ body }: { body: { userIds: number[] } }) => ({
    userInsights: body.userIds.flatMap((id) => (dates[id] ? [{ targetUser: id, profileInsights: [at(dates[id])] }] : [])),
  });
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('people in search', () => {
  it('says on every result how old the account is and whom you both know', async () => {
    page(grid(card(1), card(2), card(3, false)));
    const { roblox, errors } = await run('peopleFound', WHERE, {
      [INSIGHTS]: {
        userInsights: [
          { targetUser: 1, profileInsights: [at('2016-03-02T12:00:00Z'), mutual] },
          { targetUser: 2, profileInsights: [at('2026-06-12T12:00:00Z')] },
        ],
      },
    });
    await vi.waitFor(() => expect(lines()).toEqual(['Joined Mar 2, 20161 mutual friend', 'New account, made 3 days ago']));
    expect($('.rn-stranger > span').title).toBe(`${moment(Date.parse('2016-03-02T12:00:00Z'))} (10 years ago)`);
    expect($('.player-search-card-caption').lastElementChild?.className).toContain('rn-stranger');
    expect(roblox.to(INSIGHTS)).toHaveLength(1);
    expect(roblox.calls).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('asks only about cards that are on the screen', async () => {
    FakeIntersections.visible = false;
    page(grid(card(1), card(2)));
    const { roblox } = await run('peopleFound', WHERE, {
      [INSIGHTS]: dated({ 1: '2016-03-02T12:00:00Z', 2: '2017-03-02T12:00:00Z' }),
    });
    await settle();
    expect(roblox.calls).toHaveLength(0);
    FakeIntersections.show($$('article')[1] as Element);
    await vi.waitFor(() => expect(lines()).toEqual(['Joined Mar 2, 2017']));
    expect(roblox.to(INSIGHTS)[0]?.body).toMatchObject({ userIds: [2] });
  });

  it('never says something about the wrong person when Roblox uses a card again', async () => {
    page(grid(card(1)));
    let release: (answer: unknown) => void = () => undefined;
    await run('peopleFound', WHERE, {
      [INSIGHTS]: ({ body }: { body: { userIds: number[] } }) => {
        const answer = dated({ 1: '2016-01-02T12:00:00Z', 2: '2017-01-02T12:00:00Z', 3: '2018-01-02T12:00:00Z' })({ body });
        if (body.userIds[0] !== 2) return answer;
        return new Promise((resolve) => {
          release = () => resolve(answer);
        });
      },
    });
    await vi.waitFor(() => expect(lines()).toEqual(['Joined Jan 2, 2016']));
    const link = $<HTMLAnchorElement>('article a');
    link.href = 'https://www.roblox.com/users/2/profile';
    await vi.waitFor(() => expect(lines()).toEqual([]));
    await settle();
    link.href = 'https://www.roblox.com/users/3/profile';
    await vi.waitFor(() => expect(lines()).toEqual(['Joined Jan 2, 2018']));
    release(null);
    await settle();
    expect(lines()).toEqual(['Joined Jan 2, 2018']);
  });

  it('says nothing when Roblox does not answer', async () => {
    page(grid(card(1)));
    const { errors, roblox } = await run('peopleFound', WHERE, {
      [INSIGHTS]: status(429),
      'users /v1/users/1': status(429),
    });
    await vi.waitFor(() => expect(roblox.calls.length).toBeGreaterThan(1));
    await settle();
    expect(lines()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('reports what is not the fault of Roblox', async () => {
    page('<div id="list"></div>');
    const { api, errors } = await run('peopleFound', WHERE);
    vi.spyOn(api.users, 'insight').mockRejectedValue(new Error('ours'));
    $('#list').innerHTML = grid(card(1));
    await vi.waitFor(() => expect(errors).toMatchObject([{ message: 'ours' }]));
  });

  it('adds nothing once it is off', async () => {
    page(grid(card(1)));
    const { stop } = await run('peopleFound', WHERE, { [INSIGHTS]: dated({ 1: '2016-01-02T12:00:00Z' }) });
    await vi.waitFor(() => expect(lines()).toHaveLength(1));
    stop();
    expect($$('.rn')).toHaveLength(0);
  });
});
