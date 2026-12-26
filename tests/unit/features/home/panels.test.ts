import { describe, expect, it, vi } from 'vitest';
import type { Where } from '../../../../src/core/watch.ts';
import { HOME_ANCHOR, homePanel } from '../../../../src/features/home/panels.ts';
import { $, $$, page, run, signIn } from '../../../support/feature.ts';
import type { Call } from '../../../support/roblox.ts';
import { experience } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const PAGE = '<div id="HomeContainer"><div class="friend-carousel-container"></div><div id="next"></div></div>';

const classes = () => $$('.rn-home-panels > *').map((panel) => [panel.className.split(' ')[2], panel.style.order]);

const ROUTES = {
  'apis /search-landing-page-api/v1': {
    sorts: [{ sortId: 'RecentlyVisited', games: [{ universeId: 1, rootPlaceId: 10, name: 'One' }] }],
  },
  'games /v1/games': { data: [experience(1, { updated: new Date().toISOString() })] },
  'friends /v1/users/7/friends/online': { data: [{ id: 2, userPresence: { lastLocation: 'Kite', rootPlaceId: 20 } }] },
  'users /v1/users': ({ body }: Call) => ({
    data: (body as { userIds: number[] }).userIds.map((id) => ({ id, name: `u${id}`, displayName: `User ${id}` })),
  }),
};

describe('the column below your friends', () => {
  it('has each row in its own place, whichever comes first', () => {
    page(PAGE);
    const anchor = $(HOME_ANCHOR);
    const place = (node: Element, where: Where, target: Element) => {
      target[where === 'end' ? 'append' : where](node);
      return () => node.remove();
    };
    for (const name of ['updates', 'friends', 'prices'] as const) {
      const root = document.createElement('section');
      root.id = name;
      homePanel(place, anchor, name, root);
    }
    expect($$('.rn-home-panels')).toHaveLength(1);
    expect(anchor.nextElementSibling).toBe($('.rn-home-panels'));
    expect(['friends', 'prices', 'updates'].map((name) => $(`#${name}`).style.order)).toEqual(['1', '2', '3']);
  });

  it('is shared by the friends who play and the new updates, and stays while one of them is on', async () => {
    signIn();
    page(PAGE);
    const { vault, errors } = await run('friendsPlaying', HOME, ROUTES, {}, ['freshUpdates']);
    await vi.waitFor(() => expect($$('.rn-home-panels > .rn-panel')).toHaveLength(2));
    expect($$('.rn-home-panels')).toHaveLength(1);
    expect(classes().sort()).toEqual([
      ['rn-friends-playing', '1'],
      ['rn-updates', '3'],
    ]);

    await vault.settings.update((saved) => ({ ...saved, friendsPlaying: { on: false } }));
    expect(classes()).toEqual([['rn-updates', '3']]);
    await vault.settings.update((saved) => ({ ...saved, freshUpdates: { on: false } }));
    expect($$('.rn-home-panels, .rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('comes back with all its rows when Roblox draws Home again', async () => {
    signIn();
    page(PAGE);
    await run('friendsPlaying', HOME, ROUTES, {}, ['freshUpdates']);
    await vi.waitFor(() => expect($$('.rn-home-panels > .rn-panel')).toHaveLength(2));
    $('#HomeContainer').remove();
    page(PAGE);
    await vi.waitFor(() => expect($$('.friend-carousel-container + .rn-home-panels > .rn-panel')).toHaveLength(2));
    expect($$('.rn-home-panels')).toHaveLength(1);
  });

  it('takes a row that is turned on again into the same column', async () => {
    signIn();
    page(PAGE);
    const { vault } = await run('friendsPlaying', HOME, ROUTES, {}, ['freshUpdates']);
    await vi.waitFor(() => expect($$('.rn-home-panels > .rn-panel')).toHaveLength(2));
    await vault.settings.update((saved) => ({ ...saved, friendsPlaying: { on: false } }));
    expect($$('.rn-home-panels > .rn-panel')).toHaveLength(1);
    await vault.settings.update((saved) => ({ ...saved, friendsPlaying: { on: true } }));
    await vi.waitFor(() => expect($$('.rn-home-panels > .rn-panel')).toHaveLength(2));
    expect($$('.rn-home-panels')).toHaveLength(1);
  });
});
