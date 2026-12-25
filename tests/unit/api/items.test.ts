import { describe, expect, it } from 'vitest';
import { type Item, lastPrice, priceOf } from '../../../src/api/items.ts';
import { gone, ISO, MINUTE, setup, TIME } from './harness.ts';

const entry = (change: Partial<Item> = {}) =>
  ({ itemRestrictions: [], lowestResalePrice: 0, isOffSale: true, price: 10, ...change }) as Item;

describe('what something cost before it went off sale', () => {
  it.each([
    ['went off sale', entry(), 10],
    ['was free', entry({ price: 0 }), 0],
    ['is still for sale', entry({ isOffSale: false }), null],
    ['is limited, so people still sell it', entry({ itemRestrictions: ['Limited'] }), null],
    ['never had a price', entry({ price: null }), null],
    ['was never for sale, as a prize', entry({ price: 1 }), null],
  ])('something that %s: %s', (_, item, expected) => {
    expect(lastPrice(item)).toBe(expected);
  });

  it('a limited item that is sold out costs what an owner asks, even one Robux', () => {
    const soldOut = { itemRestrictions: ['Limited'], unitsAvailableForConsumption: 0, isOffSale: false };
    expect(priceOf(entry({ ...soldOut, lowestResalePrice: 1 }))).toBe(1);
    expect(priceOf(entry({ ...soldOut, unitsAvailableForConsumption: 1 }))).toBe(10);
  });
});

it('keeps who made an item, and refuses an unknown kind of item or creator', async () => {
  const { api } = setup({
    'catalog /v1/catalog/items/1/details': { id: 1, itemType: 'Bundle', name: 'B', creatorType: 'Group' },
    'catalog /v1/catalog/items/2/details': { id: 2, itemType: 'Badge', name: 'B' },
    'catalog /v1/catalog/items/3/details': { id: 3, itemType: 'Asset', name: 'B', creatorType: 'Robot' },
  });
  expect(await api.items.get(1, 'Bundle')).toMatchObject({ itemType: 'Bundle', creatorType: 'Group' });
  await expect(api.items.get(2, 'Asset')).rejects.toMatchObject({ kind: 'shape' });
  expect(await api.items.get(3, 'Asset')).toMatchObject({ creatorType: 'User' });
});

describe('the bundles that an asset is part of', () => {
  const route = 'catalog /v1/assets/4/bundles';

  it('lists them by id and name', async () => {
    const { api, asked, wait } = setup({ [route]: { data: [{ id: 1, name: 'Knight', more: 2 }, { id: 2 }] } });
    expect(await api.items.bundles(4)).toEqual([{ id: 1, name: 'Knight' }]);
    wait(10 * MINUTE - 1);
    await api.items.bundles(4);
    expect(asked()).toEqual(['GET https://catalog.roblox.com/v1/assets/4/bundles?limit=100&sortOrder=Asc']);
    wait(1);
    await api.items.bundles(4);
    expect(asked()).toHaveLength(2);
  });

  it('asks nothing for somebody who has left', async () => {
    const { api, asked } = setup({ [route]: { data: [] } });
    await expect(api.items.bundles(4, gone())).rejects.toMatchObject({ name: 'AbortError' });
    expect(asked()).toEqual([]);
  });
});

describe('the copies of a limited item', () => {
  const route = 'inventory /v2/assets/4/owners';

  it('says which number, whose it is and since when, as far as that is known', async () => {
    const { api } = setup({
      [route]: {
        data: [
          { serialNumber: 3, owner: { id: 8, type: 'User' }, updated: ISO },
          { serialNumber: 0, owner: null, updated: ISO },
          { owner: { id: 9, type: 'Group' }, updated: ISO },
          { serialNumber: 4, owner: null },
        ],
        nextPageCursor: 'n',
      },
    });
    expect(await api.items.copies(4, 'Asc', null)).toEqual({
      data: [
        { serial: 3, owner: 8, since: TIME },
        { serial: null, owner: null, since: TIME },
        { serial: null, owner: null, since: TIME },
      ],
      next: 'n',
    });
  });

  it('asks a hundred at a time, from either end, and goes on where it was', async () => {
    const { api, asked } = setup({ [route]: { data: [] } });
    await api.items.copies(4, 'Asc', null);
    await api.items.copies(4, 'Desc', 'c');
    expect(asked()).toEqual([
      'GET https://inventory.roblox.com/v2/assets/4/owners?limit=100&sortOrder=Asc',
      'GET https://inventory.roblox.com/v2/assets/4/owners?limit=100&sortOrder=Desc&cursor=c',
    ]);
  });

  it('is kept for five minutes', async () => {
    const { api, asked, wait } = setup({ [route]: { data: [] } });
    await api.items.copies(4, 'Asc', null);
    wait(5 * MINUTE - 1);
    await api.items.copies(4, 'Asc', null);
    expect(asked()).toHaveLength(1);
    wait(1);
    await api.items.copies(4, 'Asc', null);
    expect(asked()).toHaveLength(2);
  });

  it('asks nothing for somebody who has left', async () => {
    const { api, asked } = setup({ [route]: { data: [] } });
    await expect(api.items.copies(4, 'Asc', null, gone())).rejects.toMatchObject({ name: 'AbortError' });
    expect(asked()).toEqual([]);
  });
});
