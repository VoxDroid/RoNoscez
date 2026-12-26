import { beforeEach, describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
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
      ['Updated', '3 days ago'],
      ['Favorites', '12,345'],
      ['Item ID', '100'],
    ]);
    expect(hint('Updated')).toMatch(/January 7, 2026/);
    expect(roblox.to(DETAILS)[0]?.url.href).toBe('https://catalog.roblox.com/v1/catalog/items/100/details?itemType=Asset');
    expect(roblox.to(UPDATED)[0]?.url.pathname).toBe('/v2/assets/100/details');
  });

  it('asks for no change date for a bundle', async () => {
    page(PAGE);
    const { roblox } = await run('itemFacts', BUNDLE, routes({}, { itemType: 'Bundle' }));
    await loaded();
    expect(labels()).toEqual(['Original price', 'Copies', 'Favorites', 'Item ID']);
    expect(roblox.to(UPDATED)).toEqual([]);
    expect(roblox.to(DETAILS)[0]?.url.searchParams.get('itemType')).toBe('Bundle');
  });

  it.each([
    ['an item that is not limited has no original price', { itemRestrictions: [] }, 'Original price'],
    ['a limited item without a price has none either', { price: null }, 'Original price'],
    ['an item that is made without end', { totalQuantity: 0 }, 'Copies'],
  ])('leaves out what does not apply: %s', async (_, entry, label) => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({}, entry));
    await loaded();
    expect(labels()).not.toContain(label);
    expect(labels()).toContain('Favorites');
  });

  it('does not count favorites by the day when nobody knows how old it is', async () => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({}, { itemCreatedUtc: null }));
    await loaded();
    expect(hint('Favorites')).toBeNull();
  });

  it('leaves out what the page of Roblox says itself while new copies are left', async () => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({}, { unitsAvailableForConsumption: 15 }));
    await loaded();
    expect(labels()).toEqual(['Updated', 'Favorites', 'Item ID']);
  });

  it('does without the change date when that cannot be had', async () => {
    page(PAGE);
    await run('itemFacts', ASSET, routes({ [UPDATED]: status(500) }));
    await loaded();
    expect(labels()).toEqual(['Original price', 'Copies', 'Favorites', 'Item ID']);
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
      ['Limit per person', '2'],
      ['For sale', 'In experiences: 2'],
      ['Goes off sale', 'in 10 days'],
      ['Updated', '3 days ago'],
      ['Favorites', '12,345'],
      ['Pieces', '2'],
      ['Can be recolored', 'Yes'],
      ['Item ID', '100'],
      ['Product ID', '777'],
    ]);
    // How today compares is said once, by Price history.
    expect(hint('Average sale')).toBeNull();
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

  describe('under the words of Roblox that it is not for sale', () => {
    const ROW = '<div class="price-row-container"><div class="price-container-text"><b>Not for sale.</b></div></div>';
    const OFF = { isOffSale: true, itemRestrictions: [], totalQuantity: 0, lowestResalePrice: 0, price: 250 };
    const sale = (offSaleDeadline: string | null) => ({ [MARKET]: [{ collectibleItemId: 'abc-123', offSaleDeadline }] });
    const PAST = sale('2026-01-05T12:00:00Z');
    const line = () => textOf($('.price-container-text > .rn-last-sale'));

    it('says when it was last on sale and for how much, and not twice', async () => {
      page(ROW + PAGE);
      const { errors } = await run('itemFacts', ASSET, routes(PAST, OFF));
      await vi.waitFor(() => expect(line()).toBe('Last on sale Jan 5, 2026 · Robux 250'));
      expect($('.rn-last-sale time').getAttribute('title')).toBe('5 days ago');
      expect(labels()).not.toContain('Last on sale');
      expect(labels()).not.toContain('Last price');
      expect(errors).toEqual([]);
    });

    it.each([
      ['only the price is known', { price: 250 }, sale(null), 'Last price Robux 250'],
      ['it was free', { price: 0 }, PAST, 'Last on sale Jan 5, 2026 · Free'],
      ['only the day is known', { price: null }, PAST, 'Last on sale Jan 5, 2026'],
      ['all copies of a limited item are gone', { itemRestrictions: ['Limited'] }, PAST, 'Last on sale Jan 5, 2026'],
    ])('says what there is when %s', async (_, entry, market, text) => {
      page(ROW + PAGE);
      await run('itemFacts', ASSET, routes(market, { ...OFF, ...entry }));
      await vi.waitFor(() => expect(line()).toBe(text));
    });

    it.each([
      ['it was a prize and never sold', { price: 1 }, PAST],
      ['nothing is known', { price: null }, sale('0001-01-01T00:00:00')],
      ['somebody sells a copy', { itemRestrictions: ['Limited'], lowestResalePrice: 900 }, PAST],
    ])('stays empty when %s', async (_, entry, market) => {
      page(ROW + PAGE);
      const { roblox } = await run('itemFacts', ASSET, routes(market, { ...OFF, ...entry }));
      await loaded();
      await vi.waitFor(() => expect(roblox.to(MARKET)).toHaveLength(1));
      await pause(10);
      expect(line()).toBe('');
      expect(labels().includes('Last on sale')).toBe('lowestResalePrice' in entry);
    });

    it('is not there while it is for sale', async () => {
      page(ROW + PAGE);
      await run('itemFacts', ASSET, routes(PAST, { ...OFF, isOffSale: false }));
      await loaded();
      await pause(10);
      expect($$('.rn-last-sale')).toHaveLength(0);
      expect(labels()).not.toContain('Last on sale');
    });

    it('stands among the details on a page without that row', async () => {
      page(PAGE);
      await run('itemFacts', ASSET, routes(PAST, OFF));
      await vi.waitFor(() => expect(facts()).toContainEqual(['Last on sale', '5 days ago']));
      expect(facts()[0]).toEqual(['Last price', 'Robux 250']);
    });
  });

  it('says when a limited item was last sold', async () => {
    page(PAGE);
    const sold = { ...history(4000), priceDataPoints: [{ value: 4200, date: '2026-01-08T00:00:00Z' }] };
    await run('itemFacts', ASSET, routes({ [HISTORY]: sold }));
    await vi.waitFor(() => expect(facts()).toContainEqual(['Last sold', 'Robux 4,200Jan 8, 2026']));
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

describe('since when something is yours', () => {
  const INVENTORY = 'inventory /v2/users/7/inventory/8';
  const MINE = { assetType: 8, owned: true };
  const thing = (assetId: number, created: string) => ({ assetId, assetName: 'Fine Hat', created });
  const list = (entries: unknown[], nextPageCursor: string | null = null) => ({ data: entries, nextPageCursor });

  async function open(routesFor: Record<string, unknown>, entry: Record<string, unknown> = MINE, me = 7) {
    if (me) signIn(me);
    page(PAGE);
    const running = await run('itemFacts', ASSET, routes(routesFor, entry));
    await loaded();
    return running;
  }

  it('says how long ago, and when exactly while pointed at', async () => {
    const { roblox, errors } = await open({
      [INVENTORY]: list([thing(99, '2020-01-01T12:00:00Z'), thing(100, '2025-12-10T12:00:00Z')]),
    });
    await vi.waitFor(() => expect(facts()).toContainEqual(['Yours since', '4 weeks ago']));
    expect(hint('Yours since')).toMatch(/December 10, 2025/);
    expect(labels().indexOf('Yours since')).toBeLessThan(labels().indexOf('Updated'));
    expect(roblox.to(INVENTORY).map((call) => call.url.search)).toEqual(['?limit=100&sortOrder=Desc']);
    expect(errors).toEqual([]);
  });

  it('looks at up to five pages of that kind of thing', async () => {
    let asked = 0;
    const { roblox } = await open({
      [INVENTORY]: () => list([thing(++asked, '2025-01-01T12:00:00Z')], `page${asked}`),
    });
    await vi.waitFor(() => expect(roblox.to(INVENTORY)).toHaveLength(5));
    await pause(10);
    expect(roblox.to(INVENTORY)).toHaveLength(5);
    expect(labels()).not.toContain('Yours since');
  });

  it.each([
    ['it is not among what you have', list([thing(99, '2025-01-01T12:00:00Z')])],
    ['you have nothing of that kind', list([])],
    ['the list is private', status(403)],
    ['the list cannot be had', status(500)],
  ])('says nothing when %s', async (_, answer) => {
    const { roblox, errors } = await open({ [INVENTORY]: answer });
    await vi.waitFor(() => expect(roblox.to(INVENTORY).length).toBeGreaterThan(0));
    await pause(10);
    expect(labels()).not.toContain('Yours since');
    expect(labels()).toContain('Favorites');
    expect(errors).toEqual([]);
  });

  it.each([
    ['somebody else has it, or nobody', { assetType: 8, owned: false }, 7],
    ['Roblox does not say what kind it is', { assetType: null, owned: true }, 7],
    ['nobody is signed in', MINE, 0],
  ])('asks for no list when %s', async (_, entry, me) => {
    const { roblox } = await open({ [INVENTORY]: list([thing(100, '2025-01-01T12:00:00Z')]) }, entry, me);
    await pause(10);
    expect(roblox.to(INVENTORY)).toEqual([]);
    expect(labels()).not.toContain('Yours since');
  });

  it('shows the rest at once, and adds the date when the list arrives', async () => {
    let late: (value: unknown) => void = () => undefined;
    await open({ [INVENTORY]: () => new Promise((resolve) => (late = resolve)) });
    expect(labels()).toContain('Favorites');
    expect(labels()).not.toContain('Yours since');
    late(list([thing(100, '2026-01-09T12:00:00Z')]));
    await vi.waitFor(() => expect(facts()).toContainEqual(['Yours since', 'yesterday']));
  });
});
