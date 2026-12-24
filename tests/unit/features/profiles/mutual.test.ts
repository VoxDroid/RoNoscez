import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/users/42/profile';
const INSIGHTS = 'apis /profile-insights-api/v1/multiProfileInsights';
const HEADER = '<div class="user-profile-header"></div>';

const answer = (friends: Record<string, { username: string; displayName: string }>) => ({
  userInsights: [
    { targetUser: 42, profileInsights: [{ somethingElse: {} }, { mutualFriendInsight: { mutualFriends: friends } }] },
  ],
});

const TWO = answer({
  '5': { username: 'ann', displayName: 'Ann' },
  '6': { username: 'bob', displayName: 'Bobby' },
});

const settle = () => new Promise((resolve) => setTimeout(resolve));
const rows = () => $$('dialog article').map((row) => [textOf($('a', row)), textOf($('p', row))]);

async function open(routes: Record<string, unknown> = { [INSIGHTS]: TWO }, me = 7, where = WHERE) {
  if (me) signIn(me);
  page(HEADER);
  return run('mutualFriends', where, routes);
}

async function ready(routes?: Record<string, unknown>) {
  const running = await open(routes);
  await vi.waitFor(() => expect($$('.user-profile-header button')).toHaveLength(1));
  return running;
}

describe('mutual friends', () => {
  it('offers the friends you share and lists them', async () => {
    const { roblox, errors } = await ready();
    expect(textOf($('.user-profile-header button'))).toBe('2 mutual friends');
    expect(roblox.to(INSIGHTS)[0]?.body).toEqual({ userIds: [42], rankingStrategy: 'tc_info_boost' });
    byName('2 mutual friends').click();
    expect(textOf($('dialog h2'))).toBe('Mutual friends');
    expect(rows()).toEqual([
      ['Ann', '@ann'],
      ['Bobby', '@bob'],
    ]);
    expect($$('dialog article a').map((link) => link.getAttribute('href'))).toEqual(['/users/5/profile', '/users/6/profile']);
    expect(errors).toEqual([]);
  });

  it('says since when you are friends', async () => {
    const seconds = Date.parse('2025-01-02T12:00:00Z') / 1000;
    const friendshipAgeInsight = { friendsSinceDateTime: { seconds, nanos: 5 } };
    await open({ [INSIGHTS]: { userInsights: [{ targetUser: 42, profileInsights: [{ friendshipAgeInsight }] }] } });
    await vi.waitFor(() => expect(textOf($('.rn-shelf'))).toBe('Friends since Jan 2, 2025'));
    expect($('.rn-pill').title).toContain('January 2, 2025');
    expect($$('.rn-shelf button')).toHaveLength(0);
  });

  it('counts one friend as one', async () => {
    await ready({ [INSIGHTS]: answer({ '5': { username: 'ann', displayName: 'Ann' } }) });
    expect(textOf($('.user-profile-header button'))).toBe('1 mutual friend');
  });

  it('shows twenty at first', async () => {
    const friends = Object.fromEntries(
      Array.from({ length: 21 }, (_, index) => [String(index + 1), { username: `u${index}`, displayName: `U${index}` }]),
    );
    await ready({ [INSIGHTS]: answer(friends) });
    byName('21 mutual friends').click();
    expect(rows()).toHaveLength(20);
    byName('Show more', $('dialog')).click();
    expect(rows()).toHaveLength(21);
  });

  it('keeps a hostile name as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await ready({ [INSIGHTS]: answer({ '5': { username: name, displayName: name } }) });
    byName('1 mutual friend').click();
    expect(rows()).toEqual([[name, `@${name}`]]);
    expect($$('dialog article img')).toHaveLength(0);
  });

  it.each([
    ['for a visitor who is signed out', 0, WHERE],
    ['on your own profile', 42, WHERE],
  ])('asks nothing %s', async (_, me, where) => {
    const { roblox } = await open({ [INSIGHTS]: TWO }, me, where);
    await settle();
    expect(roblox.calls).toHaveLength(0);
    expect($$('.rn')).toHaveLength(0);
  });

  it.each([
    ['there are none', answer({})],
    ['Roblox has no insight', { userInsights: [] }],
  ])('adds nothing when %s', async (_, data) => {
    const { roblox, errors } = await open({ [INSIGHTS]: data });
    await vi.waitFor(() => expect(roblox.to(INSIGHTS)).toHaveLength(1));
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('adds nothing and reports a failure', async () => {
    const { errors } = await open({ [INSIGHTS]: status(500) });
    await vi.waitFor(() => expect(errors).toMatchObject([{ kind: 'server' }]));
    expect($$('.rn')).toHaveLength(0);
  });

  it('waits for a header that comes late', async () => {
    signIn();
    await run('mutualFriends', WHERE, { [INSIGHTS]: TWO });
    await settle();
    expect($$('.rn')).toHaveLength(0);
    page(HEADER);
    await vi.waitFor(() => expect($$('.user-profile-header > .rn')).toHaveLength(1));
  });

  it('adds nothing when the page is left during the request', async () => {
    let release: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open({
      [INSIGHTS]: () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    });
    await vi.waitFor(() => expect(roblox.to(INSIGHTS)).toHaveLength(1));
    stop();
    release(TWO);
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the button and the dialog away when turned off', async () => {
    const { vault } = await ready();
    byName('2 mutual friends').click();
    await vault.settings.update((saved) => ({ ...saved, mutualFriends: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
  });
});
