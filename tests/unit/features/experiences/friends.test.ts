import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/games/20/Game';
const PLAYED = 'friends /v1/users/7/friendsWhoPlayed';
const PEOPLE = 'users /v1/users';
const HTML =
  '<div class="game-calls-to-action"></div><div id="game-detail-meta-data" data-universe-id="9" data-place-id="20" data-root-place-id="20"></div>';
const ROUTES = {
  [PLAYED]: { data: [{ friendUserId: 1, lastPlayedTimestamp: null }, { friendUserId: 2 }] },
  [PEOPLE]: {
    data: [
      { id: 1, name: 'ann', displayName: 'Ann' },
      { id: 2, name: 'bob' },
    ],
  },
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(routes: Record<string, unknown> = {}, me = 7) {
  if (me) signIn(me);
  page(HTML);
  return run('friendsPlayed', WHERE, { ...ROUTES, ...routes });
}

describe('friends who played', () => {
  it('counts them under the buttons, and lists them when pressed', async () => {
    const { roblox, errors } = await open();
    await vi.waitFor(() => expect(textOf($('.game-calls-to-action .rn-shelf'))).toBe('2 friends played this'));
    expect(roblox.to(PLAYED)[0]?.headers['roblox-universe-id']).toBe('9');
    expect(roblox.to(PEOPLE)).toHaveLength(0);
    // All of it, for where it is cut off.
    expect(byName('2 friends played this').title).toBe('2 friends played this');
    byName('2 friends played this').click();
    expect(textOf($('dialog h2'))).toBe('Friends who played this');
    await vi.waitFor(() =>
      expect(
        $$('dialog article').map((row) => [textOf($('a', row)), textOf($('p', row)), $('a', row).getAttribute('href')]),
      ).toEqual([
        ['Ann', '@ann', '/users/1/profile'],
        ['bob', '@bob', '/users/2/profile'],
      ]),
    );
    expect(errors).toEqual([]);
  });

  it.each([
    ['nobody did', { data: [] }],
    ['Roblox is busy', status(429)],
  ])('says nothing when %s', async (_, answer) => {
    const { roblox, errors } = await open({ [PLAYED]: answer });
    await vi.waitFor(() => expect(roblox.to(PLAYED).length).toBeGreaterThan(0));
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('asks nothing when signed out', async () => {
    const { roblox } = await open({}, 0);
    await settle();
    expect(roblox.calls).toEqual([]);
  });

  it('adds nothing when the page is left during the request', async () => {
    const { stop, roblox } = await open({ [PLAYED]: () => new Promise(() => undefined) });
    await vi.waitFor(() => expect(roblox.to(PLAYED)).toHaveLength(1));
    stop();
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });
});
