import { describe, expect, it } from 'vitest';
import { type Item, lastOnSale, lastPrice, type Market, priceOf, saleEnd } from '../../../src/api/items.ts';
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

  const NEVER = Date.parse('0001-01-01T00:00:00Z');
  const sale = (offSaleDeadline: number | null) => ({ offSaleDeadline }) as Market;
  const on = (offSaleDeadline: number | null, change: Partial<Item> = {}) => entry({ offSaleDeadline, ...change });

  it('the end of a sale comes from whoever knows it, and "never" is none', () => {
    expect(saleEnd(on(5), sale(9))).toBe(5);
    expect(saleEnd(on(null), sale(9))).toBe(9);
    expect(saleEnd(on(NEVER), sale(9))).toBe(9);
    expect(saleEnd(on(NEVER), sale(NEVER))).toBeNull();
    expect(saleEnd(on(null), null)).toBeNull();
  });

  it.each([
    ['is off sale', on(null), sale(TIME), TIME],
    ['was free', on(null, { price: 0 }), sale(TIME), TIME],
    ['is back on sale', on(TIME, { isOffSale: false }), null, null],
    ['was a prize', on(TIME, { price: 1 }), null, null],
    ['has a sale that ends later', on(Date.now() + 1e9), null, null],
    ['says nothing about it', on(null), null, null],
  ])('the last day on sale of something that %s', (_, item, market, expected) => {
    expect(lastOnSale(item, market)).toBe(expected);
  });

  it('a limited item that is sold out costs what an owner asks, even one Robux', () => {
    const soldOut = { itemRestrictions: ['Limited'], unitsAvailableForConsumption: 0, isOffSale: false };
    expect(priceOf(entry({ ...soldOut, lowestResalePrice: 1 }))).toBe(1);
    expect(priceOf(entry({ ...soldOut, unitsAvailableForConsumption: 1 }))).toBe(10);
  });

  it('one with new copies left costs what those do, unless an owner asks for less', () => {
    const both = { itemRestrictions: ['Collectible'], unitsAvailableForConsumption: 2907, isOffSale: false };
    expect(priceOf(entry({ ...both, lowestResalePrice: 497 }))).toBe(10);
    expect(priceOf(entry({ ...both, lowestResalePrice: 7 }))).toBe(7);
    expect(priceOf(entry({ ...both, lowestResalePrice: 497, isOffSale: true }))).toBe(497);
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

describe('an item', () => {
  const route = 'catalog /v1/catalog/items/1/details';

  it('keeps what is behind it', async () => {
    const { api } = setup({
      [route]: {
        id: 1,
        itemType: 'Bundle',
        name: 'B',
        description: 'Shiny',
        taxonomy: [{ taxonomyName: 'Accessories' }, { other: 1 }],
        productId: 55,
        offSaleDeadline: ISO,
        saleLocationType: 'ShopOnly',
        isRecolorable: true,
        bundledItems: [{ id: 2, type: 'Asset', name: 'Part' }, { type: 'Asset' }],
      },
    });
    expect(await api.items.get(1, 'Bundle')).toMatchObject({
      description: 'Shiny',
      taxonomy: [{ taxonomyName: 'Accessories' }],
      productId: 55,
      offSaleDeadline: TIME,
      saleLocationType: 'ShopOnly',
      isRecolorable: true,
      bundledItems: [{ id: 2, type: 'Asset' }],
    });
  });

  it('has something for what Roblox leaves out', async () => {
    const { api } = setup({ [route]: { id: 1, itemType: 'Asset', name: 'B' } });
    expect(await api.items.get(1, 'Asset')).toMatchObject({
      description: '',
      taxonomy: [],
      productId: null,
      offSaleDeadline: null,
      saleLocationType: '',
      isRecolorable: false,
      bundledItems: [],
    });
  });
});

describe('the sale of an item', () => {
  const route = 'apis /marketplace-items/v1/items/details';

  it('is what Roblox says about exactly that one', async () => {
    const { api, asked, roblox } = setup({
      [route]: [
        { collectibleItemId: 'other', sales: 1 },
        { collectibleItemId: 'abc', sales: 7, quantityLimitPerUser: 2, universeIds: [3, 'x'], offSaleDeadline: ISO },
      ],
    });
    expect(await api.items.market('abc')).toEqual({
      collectibleItemId: 'abc',
      sales: 7,
      quantityLimitPerUser: 2,
      universeIds: [3],
      offSaleDeadline: TIME,
    });
    expect(asked()).toEqual(['POST https://apis.roblox.com/marketplace-items/v1/items/details']);
    expect(roblox.calls[0]?.body).toEqual({ itemIds: ['abc'] });
  });

  it('counts nothing where Roblox says nothing', async () => {
    const { api } = setup({ [route]: [{ collectibleItemId: 'abc' }] });
    expect(await api.items.market('abc')).toEqual({
      collectibleItemId: 'abc',
      sales: 0,
      quantityLimitPerUser: 0,
      universeIds: [],
      offSaleDeadline: null,
    });
  });

  it('is null when Roblox does not know it', async () => {
    const { api } = setup({ [route]: [] });
    expect(await api.items.market('abc')).toBeNull();
  });

  it('asks nothing for somebody who has left', async () => {
    const { api, asked } = setup({ [route]: [] });
    await expect(api.items.market('abc', gone())).rejects.toMatchObject({ name: 'AbortError' });
    expect(asked()).toEqual([]);
  });
});

describe('the price history', () => {
  const route = 'apis /marketplace-sales/v1/item/abc/resale-data';

  it('has the oldest first, and the average of late', async () => {
    const later = '2026-02-02T03:04:05Z';
    const points = [
      { value: 2, date: later },
      { value: 1, date: ISO },
    ];
    const { api } = setup({ [route]: { priceDataPoints: points, volumeDataPoints: points, recentAveragePrice: 123 } });
    const oldestFirst = [
      { value: 1, date: TIME },
      { value: 2, date: Date.parse(later) },
    ];
    expect(await api.items.history('abc')).toEqual({ prices: oldestFirst, sales: oldestFirst, average: 123 });
  });

  it('has an average of zero when Roblox gives none', async () => {
    const { api } = setup({ [route]: { priceDataPoints: [], volumeDataPoints: [] } });
    expect((await api.items.history('abc')).average).toBe(0);
  });
});
