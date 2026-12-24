import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, choose, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const CATEGORIES = 'inventory /v1/users/42/categories';
const list = (id: number) => `inventory /v2/users/42/inventory/${id}`;
const thing = (assetId: number, assetName: string, day: number) => ({ assetId, assetName, created: `2026-01-0${day}T12:00:00Z` });
const kind = (id: number, displayName: string) => ({ displayName, items: [{ id, displayName, type: 'AssetType' }] });
const ROUTES = {
  [CATEGORIES]: { categories: [kind(8, 'Head'), kind(41, 'Hair'), kind(13, 'Decals')] },
  [list(8)]: { data: [thing(1, 'Red Hat', 1), thing(2, 'Blue Hat', 3)] },
  [list(41)]: { data: [thing(3, 'Curls', 2)] },
  [list(13)]: { data: [thing(4, 'Poster', 4)] },
};
const names = () => $$('dialog .rn-tile-name').map(textOf);
const count = () => textOf($('dialog [role=status].rn-note'));

async function open(routes: Record<string, unknown> = {}) {
  page('<div id="inventory-container"><h1>Inventory</h1></div>');
  const running = await run('inventorySearch', 'https://www.roblox.com/users/42/inventory', { ...ROUTES, ...routes });
  await vi.waitFor(() => byName('Search this inventory').click());
  return running;
}

describe('inventory search', () => {
  it('shows everything to wear, the newest first, and since when', async () => {
    const { roblox, errors } = await open();
    await vi.waitFor(() => expect(names()).toEqual(['Blue Hat', 'Curls', 'Red Hat']));
    expect(count()).toBe('3 of 3');
    expect($$('dialog .rn-tile-numbers').map(textOf)).toEqual(['Since Jan 3, 2026', 'Since Jan 2, 2026', 'Since Jan 1, 2026']);
    expect($('dialog .rn-tile').getAttribute('href')).toBe('/catalog/2/item');
    expect(roblox.to(list(13))).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('sorts and searches', async () => {
    await open();
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    choose('Sort', 'oldest', $('dialog'));
    expect(names()).toEqual(['Red Hat', 'Curls', 'Blue Hat']);
    choose('Sort', 'name', $('dialog'));
    expect(names()).toEqual(['Blue Hat', 'Curls', 'Red Hat']);
    const box = byName<HTMLInputElement>('Search items', $('dialog'));
    box.value = 'HAT';
    box.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(names()).toEqual(['Blue Hat', 'Red Hat']));
    expect(count()).toBe('2 of 3');
    box.value = 'zzz';
    box.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing matches your search.'));
  });

  it('shows one kind, and leads creators to their store', async () => {
    await open();
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    choose('Kind', '13', $('dialog'));
    choose('Sort', 'oldest', $('dialog'));
    await vi.waitFor(() => expect(names()).toEqual(['Poster']));
    expect($('dialog .rn-tile').getAttribute('href')).toBe('https://create.roblox.com/store/asset/4');
  });

  it.each([
    ['another kind is chosen', () => choose('Kind', '8', $('dialog'))],
    ['the window is closed', () => $<HTMLDialogElement>('dialog').close()],
  ])('asks for nothing more when %s', async (_, leave) => {
    let release: (answer: unknown) => void = () => undefined;
    const waiting = new Promise((resolve) => {
      release = resolve;
    });
    const { roblox, errors } = await open({ [list(41)]: () => waiting });
    await vi.waitFor(() => expect(roblox.to(list(41))).toHaveLength(1));
    leave();
    release({ data: [thing(9, 'Late', 2)], nextPageCursor: 'more' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(roblox.to(list(41))).toHaveLength(1);
    expect(names()).not.toContain('Late');
    expect(errors).toEqual([]);
  });

  it('says when it stopped before the end', async () => {
    let turn = 0;
    await open({ [list(41)]: () => ({ data: [thing(100 + turn, 'Curls', 2)], nextPageCursor: `c${++turn}` }) });
    await vi.waitFor(() => expect(count()).toBe('12 of 12+'));
  });

  it('says when an inventory is private', async () => {
    await open({ [CATEGORIES]: status(403) });
    await vi.waitFor(() => expect(textOf($('dialog [role=alert]'))).toBe('Roblox does not share this with you.'));
  });
});
