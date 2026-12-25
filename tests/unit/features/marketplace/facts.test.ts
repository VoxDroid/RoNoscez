import { beforeEach, describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { DETAILS, item, pause, read, saveElsewhere } from './fixtures.ts';

const ASSET = 'https://www.roblox.com/catalog/100/Fine-Hat';
const BUNDLE = 'https://www.roblox.com/bundles/100/Fine-Bundle';
const UPDATED = 'economy /v2/assets/*/details';
const MARKET = 'apis /marketplace-items/v1/items/details';
const HISTORY = 'apis /marketplace-sales/v1/item/*/resale-data';
const history = (average: number) => ({ priceDataPoints: [], volumeDataPoints: [], recentAveragePrice: average });
const PAGE = '<div id="asset-resale-data-container"></div><div id="item-list-container-recommendations"></div>';

const routes = (extra: Record<string, unknown> = {}, entry: Record<string, unknown> = {}) => ({
  [DETAILS]: item(entry),
  [UPDATED]: { Updated: '2026-01-07T12:00:00Z' },
  ...extra,
});
const facts = () => read('.rn-item-facts');
const labels = () => facts().map(([label]) => label);
const hint = (label: string) =>
  $$('.rn-item-facts .rn-fact')
    .find((fact) => textOf($('dt', fact)) === label)
    ?.getAttribute('title');
const loaded = () => vi.waitFor(() => expect($$('.rn-item-facts dl')).toHaveLength(1));
const alertText = () => textOf($('.rn-item-facts [role=alert] p'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-10T12:00:00Z'));
});

describe('item details', () => {
  it('adds a part above the price chart of Roblox', async () => {
    page(PAGE);
    const { errors } = await run('itemFacts', ASSET, routes());
    await loaded();
    expect($('#asset-resale-data-container').previousElementSibling).toBe($('.rn-item-panels'));
    expect($('.rn-item-panels > .rn-item-facts').style.order).toBe('1');
    expect(textOf($('.rn-item-facts h2'))).toBe('Details');
    expect($('.rn-item-facts .rn-panel-body').hasAttribute('aria-busy')).toBe(false);
    expect(errors).toEqual([]);
  });

  it('shows everything that is known about a limited asset', async () => {
    page(PAGE);
    const { roblox } = await run('itemFacts', ASSET, routes());
    await loaded();
    expect(facts()).toEqual([
      ['Original price', 'Robux 1,000'],
      ['Copies', '2,000'],
      ['Still available', '15'],
      ['Created', 'Jan 5, 2020'],
      ['Updated', '3 days ago'],
      ['Favorites', '12,345'],
      ['Item ID', '100'],
    ]);
    expect(hint('Created')).toMatch(/January 5, 2020.*\(6 years ago\)$/);
    expect(hint('Updated')).toMatch(/January 7, 2026/);
    expect(roblox.to(DETAILS)[0]?.url.href).toBe('https://catalog.roblox.com/v1/catalog/items/100/details?itemType=Asset');
    expect(roblox.to(UPDATED)[0]?.url.pathname).toBe('/v2/assets/100/details');
  });

  it('asks for no change date for a bundle', async () => {
    page(PAGE);
    const { roblox } = await run('itemFacts', BUNDLE, routes({}, { itemType: 'Bundle' }));
    await loaded();
    expect(labels()).toEqual(['Original price', 'Copies', 'Still available', 'Created', 'Favorites', 'Item ID']);
    expect(roblox.to(UPDATED)).toEqual([]);
    expect(roblox.to(DETAILS)[0]?.url.searchParams.get('itemType')).toBe('Bundle');
  });

  it.each([
    ['an item that is not limited has no original price', { itemRestrictions: [] }, 'Original price'],
    ['a limited item without a price has none either', { price: null }, 'Original price'],
    ['an item without a creation date', { itemCreatedUtc: null }, 'Created'],
    ['an item that is made without end', { totalQuantity: 0 }, 'Copies'],
  ])('leaves out what does not apply: %s', async (_, entry, label) => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({}, entry));
    await loaded();
    expect(labels()).not.toContain(label);
    expect(labels()).toContain('Favorites');
  });

  it('says nothing about copies left when none are', async () => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({}, { unitsAvailableForConsumption: 0 }));
    await loaded();
    expect(hint('Copies')).toBeNull();
  });

  it('does without the change date when that cannot be had', async () => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({ [UPDATED]: status(500) }));
    await loaded();
    expect(labels()).toEqual(['Original price', 'Copies', 'Still available', 'Created', 'Favorites', 'Item ID']);
  });

  it('adds what Roblox knows about the sale', async () => {
    page(PAGE);
    const entry = {
      offSaleDeadline: '2026-01-20T12:00:00Z',
      isRecolorable: true,
      productId: 777,
      bundledItems: [
        { id: 1, type: 'Asset' },
        { id: 2, type: 'Asset' },
        { id: 3, type: 'UserOutfit' },
      ],
    };
    const market = [{ collectibleItemId: 'abc-123', sales: 500, quantityLimitPerUser: 2, universeIds: [4, 5] }];
    const { roblox } = await run('itemFacts', ASSET, routes({ [MARKET]: market, [HISTORY]: history(4000.4) }, entry));
    await loaded();
    expect(facts()).toEqual([
      ['Original price', 'Robux 1,000'],
      ['Average sale', 'Robux 4,000'],
      ['Copies', '2,000'],
      ['Sold', '500'],
      ['Still available', '15'],
      ['Limit per person', '2'],
      ['For sale', 'In 2 experiences'],
      ['Goes off sale', 'in 10 days'],
      ['Created', 'Jan 5, 2020'],
      ['Updated', '3 days ago'],
      ['Favorites', '12,345'],
      ['Pieces', '2'],
      ['Can be recolored', 'Yes'],
      ['Item ID', '100'],
      ['Product ID', '777'],
    ]);
    expect(hint('Average sale')).toBe('25% above average');
    expect(hint('Sold')).toBe('25%');
    expect(hint('Goes off sale')).toBe('Jan 20, 2026');
    expect(hint('Favorites')).toBe('6 a day on average');
    expect(roblox.to(MARKET)[0]?.body).toEqual({ itemIds: ['abc-123'] });
  });

  it('has no daily number for something that is less than a day old', async () => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({}, { itemCreatedUtc: '2026-01-10T06:00:00Z' }));
    await loaded();
    expect(hint('Favorites')).toBeNull();
  });

  it('asks for no sales of something that cannot be sold on', async () => {
    page(PAGE);
    const { roblox } = await run('itemFacts', ASSET, routes({}, { collectibleItemId: null }));
    await loaded();
    expect(roblox.to(MARKET)).toEqual([]);
    expect(roblox.to(HISTORY)).toEqual([]);
  });

  it('asks for no average of something that is not limited', async () => {
    page(PAGE);
    const { roblox } = await run('itemFacts', ASSET, routes({}, { itemRestrictions: [] }));
    await loaded();
    expect(roblox.to(MARKET)).toHaveLength(1);
    expect(roblox.to(HISTORY)).toEqual([]);
  });

  it('does without the sales when those cannot be had', async () => {
    page(PAGE);
    const { errors } = await run('itemFacts', ASSET, routes({ [MARKET]: status(500), [HISTORY]: status(500) }));
    await loaded();
    expect(labels()).toContain('Favorites');
    expect(labels()).not.toContain('Average sale');
    expect(errors).toEqual([]);
  });

  it('copies the item ID', async () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    page(PAGE);
    await run('itemFacts', ASSET, routes());
    await loaded();
    byName('100').click();
    expect(write).toHaveBeenCalledExactlyOnceWith('100');
    await vi.waitFor(() => expect(textOf($('.rn-toast'))).toBe('Copied'));
  });

  it('says what went wrong and tries again when asked', async () => {
    page(PAGE);
    const running = await run('itemFacts', ASSET, routes({ [DETAILS]: status(500) }));
    await vi.waitFor(() => expect(alertText()).toBe('Something went wrong. Try again in a moment.'));
    expect($('.rn-item-facts .rn-panel-body').hasAttribute('aria-busy')).toBe(false);
    running.roblox.routes[DETAILS] = item();
    byName('Try again').click();
    await loaded();
    expect(labels()).toContain('Favorites');
    expect($$('[role=alert]')).toHaveLength(0);
  });

  it.each([
    ['is gone', status(404), 'Roblox has nothing here.'],
    ['makes no sense', { id: 100 }, 'Roblox changed how this works. An update of RoNoscez will fix it.'],
  ])('offers no second try when the item %s', async (_, answer, message) => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({ [DETAILS]: answer }));
    await vi.waitFor(() => expect(alertText()).toBe(message));
    expect($$('.rn-item-facts button')).toHaveLength(0);
  });

  it('waits for the place in the page', async () => {
    const { roblox } = await run('itemFacts', ASSET, routes());
    await pause(10);
    expect(roblox.calls).toEqual([]);
    expect($$('.rn-item-facts')).toHaveLength(0);
    page(PAGE);
    await loaded();
    expect($('#asset-resale-data-container').previousElementSibling).toBe($('.rn-item-panels'));
    expect($('.rn-item-panels > .rn-item-facts').style.order).toBe('1');
  });

  it('comes back when Roblox draws that part of the page again', async () => {
    page(PAGE);
    await run('itemFacts', ASSET, routes());
    await loaded();
    $('.rn-item-facts').remove();
    await vi.waitFor(() => expect($$('.rn-item-facts dl')).toHaveLength(1));
  });

  it('is removed when turned off, also while it is still loading', async () => {
    page(PAGE);
    let late: (value: unknown) => void = () => undefined;
    const { errors } = await run(
      'itemFacts',
      ASSET,
      routes({ [DETAILS]: () => new Promise((resolve) => (late = resolve)), 'catalog /v1/assets/100/bundles': { data: [] } }),
    );
    await vi.waitFor(() => expect($$('.rn-item-facts [role=status]')).toHaveLength(1));
    const body = $('.rn-item-facts .rn-panel-body');
    expect(body.getAttribute('aria-busy')).toBe('true');
    await saveElsewhere({ settings: { itemFacts: { on: false } } });
    expect($$('.rn-item-facts')).toHaveLength(0);
    late(item());
    await pause(10);
    expect($$('dl', body)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it.each([
    [{ price: 250 }, 'Robux 250'],
    [{ price: 0 }, 'Free'],
  ])('says what something cost before it went off sale: %o', async (entry, text) => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({}, { isOffSale: true, itemRestrictions: [], ...entry }));
    await loaded();
    expect(facts()[0]).toEqual(['Last price', text]);
  });

  it.each([
    ['is for sale', { itemRestrictions: [] }],
    ['is a limited item', { isOffSale: true }],
    ['was never for sale', { isOffSale: true, itemRestrictions: [], price: 1 }],
    ['has no price', { isOffSale: true, itemRestrictions: [], price: null }],
  ])('has no last price when it %s', async (_, entry) => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({}, entry));
    await loaded();
    expect(labels()).not.toContain('Last price');
  });
});
