import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { matchPage, onNavigate, samePage } from '../../../src/core/router.ts';

const at = (path: string) => matchPage(`https://www.roblox.com${path}`);

describe('matchPage', () => {
  it.each([
    ['/home', { kind: 'home' }],
    ['/home/?x=1', { kind: 'home' }],
    ['/charts', { kind: 'charts' }],
    ['/charts/top-playing-now?device=all', { kind: 'charts', list: 'top-playing-now' }],
    ['/users/inventory', { kind: 'inventory', id: null }],
    ['/users/inventory/#!/hats', { kind: 'inventory', id: null }],
    ['/discover', { kind: 'charts' }],
    ['/charts/v2/Continue?page=homePage', { kind: 'charts', list: 'Continue' }],
    ['/de/charts/v2/Favorites', { kind: 'charts', list: 'Favorites' }],
    ['/games/920587237/Adopt-Me#!/about', { kind: 'experience', id: 920587237 }],
    ['/games/1', { kind: 'experience', id: 1 }],
    ['/de/games/1/Name', { kind: 'experience', id: 1 }],
    ['/pt-br/games/1/Name', { kind: 'experience', id: 1 }],
    ['/zh-hans/games/1/Name', { kind: 'experience', id: 1 }],
    ['/users/156/profile', { kind: 'profile', id: 156 }],
    ['/users/156/profile/', { kind: 'profile', id: 156 }],
    ['/users/friends', { kind: 'friends', id: null }],
    ['/users/156/friends#!/friends', { kind: 'friends', id: 156 }],
    ['/search/users?keyword=Builder%20Man', { kind: 'people', keyword: 'Builder Man' }],
    ['/de/search/users/', { kind: 'people', keyword: '' }],
    ['/search/communities?keyword=a', { kind: 'other' }],
    ['/catalog/1365767/Valkyrie-Helm', { kind: 'item', id: 1365767, type: 'Asset' }],
    ['/bundles/192/Korblox', { kind: 'item', id: 192, type: 'Bundle' }],
    ['/catalog', { kind: 'marketplace' }],
    ['/catalog?Category=1', { kind: 'marketplace' }],
    ['/communities/7/Roblox', { kind: 'community', id: 7 }],
    ['/groups/7/Roblox', { kind: 'community', id: 7 }],
    ['/transactions', { kind: 'transactions' }],
    ['/trades?tab=Completed', { kind: 'trades' }],
    ['/users/156/trade', { kind: 'trades' }],
    ['/users/156/inventory#!/accessories', { kind: 'inventory', id: 156 }],
    // Not a page in Burmese.
    ['/my/avatar', { kind: 'avatar' }],
    ['/my/messages', { kind: 'messages' }],
    ['/my/messages/#!/inbox?conversationId=1', { kind: 'messages' }],
    ['/de/my/messages', { kind: 'messages' }],
    ['/my/games/1/Name', { kind: 'experience', id: 1 }],
    ['/badges/2124445684/Name', { kind: 'badge', id: 2124445684 }],
  ])('%s', (path, page) => {
    expect(at(path)).toEqual(page);
  });

  it.each([
    '/home',
    '/charts',
    '/games/12',
    '/users/1/profile',
    '/users/friends',
    '/users/1/friends',
    '/catalog/12',
    '/bundles/12',
    '/catalog',
    '/communities/12',
    '/transactions',
    '/trades',
    '/users/1/inventory',
    '/my/avatar',
    '/badges/12',
    '/my/messages',
  ])('%s has to be the whole address', (path) => {
    expect(at(path).kind).not.toBe('other');
    expect(at(`/about${path}`)).toEqual({ kind: 'other' });
    expect(at(`${path}x`)).toEqual({ kind: 'other' });
  });

  it.each([
    '/',
    '/homestead',
    '/games/start',
    '/games/0/x',
    '/games/99999999999999999999/x',
    '/games/12x',
    '/users/1',
    '/users/1/trades',
    '/catalogue',
    '/chartsy',
    '/avatar',
  ])('%s is none of them', (path) => {
    expect(at(path)).toEqual({ kind: 'other' });
  });

  it('never throws and never makes up an id', async () => {
    await fc.assert(
      fc.property(fc.webPath(), (path) => {
        const page = at(path.startsWith('/') ? path : `/${path}`) as { id?: number };
        if (page.id !== undefined) expect(path).toContain(String(page.id));
      }),
    );
  });
});

it('samePage looks at everything that matters', () => {
  expect(samePage(at('/games/1/a'), at('/games/1/b'))).toBe(true);
  expect(samePage(at('/games/1/a'), at('/games/2/a'))).toBe(false);
  expect(samePage(at('/catalog/1/a'), at('/bundles/1/a'))).toBe(false);
  expect(samePage(at('/home'), at('/charts'))).toBe(false);
});

describe('onNavigate', () => {
  it('listens to the Navigation API', () => {
    const navigation = new EventTarget();
    vi.stubGlobal('navigation', navigation);
    const callback = vi.fn();
    const controller = new AbortController();
    onNavigate(callback, controller.signal);
    navigation.dispatchEvent(new Event('currententrychange'));
    expect(callback).toHaveBeenCalledOnce();
    controller.abort();
    navigation.dispatchEvent(new Event('currententrychange'));
    expect(callback).toHaveBeenCalledOnce();
  });

  it('uses the older events where there is none', () => {
    vi.stubGlobal('navigation', undefined);
    const callback = vi.fn();
    const controller = new AbortController();
    onNavigate(callback, controller.signal);
    dispatchEvent(new Event('popstate'));
    dispatchEvent(new Event('hashchange'));
    expect(callback).toHaveBeenCalledTimes(2);
    controller.abort();
    dispatchEvent(new Event('popstate'));
    expect(callback).toHaveBeenCalledTimes(2);
  });
});
