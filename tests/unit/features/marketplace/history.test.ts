import * as fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { averagePrice, deal, within } from '../../../../src/features/marketplace/history.ts';
import { $, $$, byName, choose, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { FakeIntersections } from '../../../support/setup.ts';
import { DETAILS, item, pause, read, saveElsewhere } from './fixtures.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-01-10T12:00:00Z');
const ASSET = 'https://www.roblox.com/catalog/100/Fine-Hat';
const HISTORY = 'apis /marketplace-sales/v1/item/*/resale-data';
/** The box of Roblox as it is: its chart, your copies and the resellers, and tabs for them in narrow windows. */
const PAGE = `<div id="asset-resale-data-container"><ul class="nav-tabs"></ul><div class="tab-content">
  <div id="price-chart" class="tab-pane">Price Chart</div>
  <div id="item-details-limited-inventory-container" class="tab-pane active">Your Inventory</div>
  <div id="resellers" class="tab-pane"><button type="button">Buy</button></div>
</div></div><div id="item-list-container-recommendations"></div>`;

const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString();
const point = (days: number, value: number) => ({ date: daysAgo(days), value });
/** Newest first, as Roblox sends it. */
const SALES = {
  priceDataPoints: [point(2, 8000), point(60, 6000), point(200, 4000), point(400, 1000)],
  volumeDataPoints: [point(2, 1), point(60, 3), point(200, 5), point(400, 0)],
};

const routes = (entry: Record<string, unknown> = {}, history: unknown = SALES) => ({
  [DETAILS]: item(entry),
  [HISTORY]: history,
});
const facts = () => read('.rn-item-history');
const fact = (label: string) => {
  const found = $$('.rn-item-history .rn-fact').find((each) => textOf($('dt', each)) === label);
  if (!found) throw new Error(`No fact called ${label}`);
  return found;
};
const priceToday = () => textOf($('dd', fact('Price today')));
const loaded = () => vi.waitFor(() => expect($$('.rn-item-history select')).toHaveLength(1));

async function show(entry: Record<string, unknown> = {}, history: unknown = SALES) {
  page(PAGE);
  const running = await run('itemHistory', ASSET, routes(entry, history));
  await loaded();
  return running;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

describe('within', () => {
  const points = [400, 365, 91, 90, 30, 29, 0].map((days) => ({ date: NOW - days * DAY, value: days }));
  const values = (range: '30' | '90' | '365' | 'all') => within(points, range, NOW).map((entry) => entry.value);

  it('keeps the points of the period, the oldest day included', () => {
    expect(values('30')).toEqual([30, 29, 0]);
    expect(values('90')).toEqual([90, 30, 29, 0]);
    expect(values('365')).toEqual([365, 91, 90, 30, 29, 0]);
    expect(values('all')).toEqual([400, 365, 91, 90, 30, 29, 0]);
  });

  it('returns a copy and leaves the list alone', () => {
    const all = within(points, 'all', NOW);
    expect(all).not.toBe(points);
    all.length = 0;
    expect(points).toHaveLength(7);
    expect(within([], '30', NOW)).toEqual([]);
  });
});

describe('averagePrice', () => {
  const prices = [
    { date: 1, value: 100 },
    { date: 2, value: 200 },
  ];

  it('counts a day with more sales for more', () => {
    expect(
      averagePrice(prices, [
        { date: 1, value: 1 },
        { date: 2, value: 3 },
      ]),
    ).toBe(175);
  });

  it('counts a day without known sales once', () => {
    expect(averagePrice(prices, [])).toBe(150);
    expect(
      averagePrice(prices, [
        { date: 1, value: 0 },
        { date: 9, value: 50 },
      ]),
    ).toBe(150);
  });

  it('is nothing without prices', () => {
    expect(averagePrice([], [{ date: 1, value: 3 }])).toBeNull();
  });

  it('lies between the lowest and the highest price', async () => {
    const days = fc.uniqueArray(
      fc.record({ date: fc.integer({ min: 0, max: 1000 }), price: fc.nat(1_000_000), sales: fc.nat(1000) }),
      { minLength: 1, selector: (day) => day.date },
    );
    await fc.assert(
      fc.property(days, (list) => {
        const average = averagePrice(
          list.map((day) => ({ date: day.date, value: day.price })),
          list.map((day) => ({ date: day.date, value: day.sales })),
        ) as number;
        expect(average).toBeGreaterThanOrEqual(Math.min(...list.map((day) => day.price)) - 1e-6);
        expect(average).toBeLessThanOrEqual(Math.max(...list.map((day) => day.price)) + 1e-6);
      }),
    );
  });
});

describe('deal', () => {
  it('says how far the price is from the average', () => {
    expect(deal(88, 100)).toBeCloseTo(-0.12);
    expect(deal(150, 100)).toBeCloseTo(0.5);
    expect(deal(100, 100)).toBe(0);
  });

  it.each([
    [null, 100],
    [0, 100],
    [100, null],
    [100, 0],
  ])('cannot compare a price of %s with an average of %s', (price, average) => {
    expect(deal(price, average)).toBeNull();
  });
});

describe('price history', () => {
  it('adds its chart above the box of Roblox, so that the resellers in it stay right below', async () => {
    const { roblox, errors } = await show();
    const root = $('.rn-item-history');
    expect($('#asset-resale-data-container').previousElementSibling).toBe(root.parentElement);
    expect(root.parentElement?.classList.contains('rn-item-panels')).toBe(true);
    expect(root.classList.contains('rn-instead')).toBe(true);
    expect($$('#price-chart, #resellers button')).toHaveLength(2);
    expect(textOf($('h2', root))).toBe('Price history');
    expect(roblox.to(HISTORY)[0]?.url.pathname).toBe('/marketplace-sales/v1/item/abc-123/resale-data');
    expect(errors).toEqual([]);
  });

  it('shares the column of the other parts, as the last one in it', async () => {
    page(PAGE);
    await run('itemHistory', ASSET, routes(), {}, ['itemFacts']);
    await loaded();
    await vi.waitFor(() => expect($$('.rn-item-facts')).toHaveLength(1));
    expect($$('.rn-item-panels')).toHaveLength(1);
    expect($('.rn-item-history').parentElement).toBe($('.rn-item-facts').parentElement);
    expect([$('.rn-item-facts').style.order, $('.rn-item-history').style.order]).toEqual(['1', '4']);
  });

  it('starts with 90 days', async () => {
    await show();
    expect(byName<HTMLSelectElement>('Period').value).toBe('90');
    expect($$<HTMLOptionElement>('.rn-item-history option').map((option) => [option.value, textOf(option)])).toEqual([
      ['30', '30 days'],
      ['90', '90 days'],
      ['365', '1 year'],
      ['all', 'All time'],
    ]);
    expect(facts()).toEqual([
      ['Price today', '23.1% below average'],
      ['Average in this period', 'Robux 6,500'],
      ['Cheapest day', 'Robux 6,000'],
      ['Sales', '4'],
    ]);
    expect(fact('Sales').title).toBe('2 per day on days with sales');
    expect(fact('Price today').title).toBe('The lowest price right now, compared with what people paid in this period');
    expect($('dd span', fact('Price today')).className).toBe('rn-good');
  });

  it('draws the days of the period, oldest first', async () => {
    await show();
    expect(textOf($('.rn-chart figcaption'))).toBe('Jan 8, 2026: 8,000 Robux');
    expect([textOf($('.rn-chart-high')), textOf($('.rn-chart-low'))]).toEqual(['8,000 Robux', '6,000 Robux']);
    const plot = $('.rn-chart-plot');
    expect(plot.getAttribute('aria-label')).toBe('Price history');
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(textOf($('.rn-chart figcaption'))).toBe('Nov 11, 2025: 6,000 Robux');
  });

  it('counts again for another period, without asking again', async () => {
    const { roblox } = await show();
    choose('Period', '365');
    expect(facts()).toEqual([
      ['Price today', '2.2% below average'],
      ['Average in this period', 'Robux 5,111'],
      ['Cheapest day', 'Robux 4,000'],
      ['Sales', '9'],
    ]);
    expect(fact('Sales').title).toBe('3 per day on days with sales');
    choose('Period', 'all');
    expect(facts()).toEqual([
      ['Price today', '6.4% above average'],
      ['Average in this period', 'Robux 4,700'],
      ['Cheapest day', 'Robux 1,000'],
      ['Sales', '9'],
    ]);
    expect($('dd span', fact('Price today')).className).toBe('rn-bad');
    expect($$('.rn-chart')).toHaveLength(1);
    expect(roblox.to(HISTORY)).toHaveLength(1);
  });

  it('draws no chart for a single day', async () => {
    await show();
    choose('Period', '30');
    expect(priceToday()).toBe('37.5% below average');
    expect($$('.rn-chart')).toHaveLength(0);
  });

  it.each([
    [6500, 'As usual', ''],
    [6629, 'As usual', ''],
    [6371, 'As usual', ''],
    [6630, '2% above average', 'rn-bad'],
    [6370, '2% below average', 'rn-good'],
  ])('calls a price of %i against an average of 6,500 "%s"', async (price, words, tone) => {
    await show({ lowestResalePrice: price });
    expect(priceToday()).toBe(words);
    expect($('dd span', fact('Price today')).className).toBe(tone);
  });

  it('says nothing about the price today when nobody can buy the item', async () => {
    await show({ lowestResalePrice: 0, isOffSale: true });
    expect(facts().map(([label]) => label)).toEqual(['Average in this period', 'Cheapest day', 'Sales']);
  });

  it('says so when a period has no sales', async () => {
    await show({}, { priceDataPoints: [point(200, 4000)], volumeDataPoints: [point(200, 2)] });
    expect(textOf($('.rn-item-history .rn-empty'))).toBe('No sales in this period.');
    expect(facts()).toEqual([]);
    choose('Period', 'all');
    expect(facts().map(([label]) => label)).toContain('Average in this period');
    choose('Period', '30');
    expect(textOf($('.rn-item-history .rn-empty'))).toBe('No sales in this period.');
  });

  it('copes with an item that was never sold, and skips broken days', async () => {
    const history = {
      priceDataPoints: [{ value: 'x', date: daysAgo(1) }, point(3, 300), { value: 1 }],
      volumeDataPoints: [null],
    };
    await show({}, history);
    expect(facts().slice(1)).toEqual([
      ['Average in this period', 'Robux 300'],
      ['Cheapest day', 'Robux 300'],
      ['Sales', '0'],
    ]);
  });

  it('counts no sale for nothing, which is how free ones were given out, as a price', async () => {
    await show({}, { priceDataPoints: [point(2, 300), point(3, 0), point(4, 100)], volumeDataPoints: [] });
    expect(facts().slice(1, 3)).toEqual([
      ['Average in this period', 'Robux 200'],
      ['Cheapest day', 'Robux 100'],
    ]);
  });

  it('counts what was given out for nothing on those days as no sales either', async () => {
    const history = {
      priceDataPoints: [point(2, 300), point(3, 0), point(4, 100)],
      volumeDataPoints: [point(2, 5), point(3, 1000), point(4, 7)],
    };
    await show({}, history);
    expect(facts().find(([label]) => label === 'Sales')?.[1]).toMatch(/^12\b/);
  });

  it('goes away, and leaves the part of Roblox, when nothing was ever sold for more than nothing', async () => {
    page(PAGE);
    const history = { priceDataPoints: [point(2, 0), point(3, 0)], volumeDataPoints: [point(2, 9), point(3, 9)] };
    const { roblox, errors } = await run('itemHistory', ASSET, routes({}, history));
    await vi.waitFor(() => expect(roblox.to(HISTORY)).toHaveLength(1));
    await pause(10);
    expect($$('.rn-item-history, .rn-instead')).toEqual([]);
    expect($$('#asset-resale-data-container')).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('stays, and says so, for an item without any sale', async () => {
    await show({}, { priceDataPoints: [], volumeDataPoints: [] });
    expect(textOf($('.rn-item-history .rn-empty'))).toBe('No sales in this period.');
  });

  it.each([
    ['an item that is not limited', { itemRestrictions: ['ThirteenPlus'] }],
    ['an item without a sales history', { collectibleItemId: null }],
  ])('stays away for %s', async (_, entry) => {
    page(PAGE);
    const { roblox, errors } = await run('itemHistory', ASSET, routes(entry));
    await vi.waitFor(() => expect(roblox.to(DETAILS)).toHaveLength(1));
    await pause(10);
    expect($$('.rn-item-history')).toHaveLength(0);
    expect(roblox.to(HISTORY)).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('shows nothing and reports it when the item cannot be read', async () => {
    page(PAGE);
    const { errors } = await run('itemHistory', ASSET, { [DETAILS]: status(500) });
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toMatchObject({ kind: 'server' });
    expect($$('.rn-item-history')).toHaveLength(0);
  });

  it('asks for the history only when the part comes into view', async () => {
    FakeIntersections.visible = false;
    page(PAGE);
    const { roblox } = await run('itemHistory', ASSET, routes());
    await vi.waitFor(() => expect($$('.rn-item-history')).toHaveLength(1));
    FakeIntersections.show($('.rn-item-history'), false);
    await pause(10);
    expect(roblox.to(HISTORY)).toEqual([]);
    expect($('.rn-item-history').classList.contains('rn-instead')).toBe(false);
    FakeIntersections.show($('.rn-item-history'));
    await loaded();
    expect(roblox.to(HISTORY)).toHaveLength(1);
  });

  it('keeps the chart of Roblox while its own cannot be drawn', async () => {
    page(PAGE);
    const running = await run('itemHistory', ASSET, routes({}, status(500)));
    await vi.waitFor(() => expect($$('.rn-item-history [role=alert]')).toHaveLength(1));
    expect($('.rn-item-history').classList.contains('rn-instead')).toBe(false);
    running.roblox.routes[HISTORY] = SALES;
    byName('Try again').click();
    await loaded();
    expect($('.rn-item-history').classList.contains('rn-instead')).toBe(true);
    expect($$('.rn-item-history [role=alert]')).toHaveLength(0);
  });

  it('is removed when turned off, also before it was seen', async () => {
    FakeIntersections.visible = false;
    page(PAGE);
    const { roblox } = await run('itemHistory', ASSET, routes());
    await vi.waitFor(() => expect($$('.rn-item-history')).toHaveLength(1));
    await saveElsewhere({ settings: { itemHistory: { on: false } } });
    expect($$('.rn-item-history')).toHaveLength(0);
    expect(FakeIntersections.all.size).toBe(0);
    expect(roblox.to(HISTORY)).toEqual([]);
  });
});
