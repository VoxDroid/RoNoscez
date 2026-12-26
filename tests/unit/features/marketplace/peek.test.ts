import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item, Market } from '../../../../src/api/items.ts';
import { averageFact, itemAt, lastSoldFact, placesOf, saleFacts } from '../../../../src/features/marketplace/peek.ts';
import type { Fact } from '../../../../src/ui/layout.ts';
import { PAUSE } from '../../../../src/ui/peek.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { hover } from '../home/fixtures.ts';
import { DETAILS, item } from './fixtures.ts';

const PAGE = 'https://www.roblox.com/catalog';
const MARKET = 'apis /marketplace-items/v1/items/details';
const HISTORY = 'apis /marketplace-sales/v1/item/*/resale-data';
const CARD = '<div class="item-card-container"><a id="hat" href="/catalog/100/Fine-Hat">Fine Hat</a></div>';
const SALES = { priceDataPoints: [], volumeDataPoints: [], recentAveragePrice: 4000 };
const SOLD = [{ collectibleItemId: 'abc-123', sales: 500 }];
const routes = (entry: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  [DETAILS]: item(entry),
  [MARKET]: SOLD,
  [HISTORY]: SALES,
  ...extra,
});
const rest = () => vi.advanceTimersByTimeAsync(PAUSE + 100);
const read = () => $$('.rn-peek .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))].join(': '));

async function look(entry: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  page(CARD);
  const running = await run('itemPeek', PAGE, routes(entry, extra));
  hover($('#hat'));
  await rest();
  return running;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-10T12:00:00Z'));
});

describe('the item behind a card', () => {
  it('is found from anything inside of the card', () => {
    page(`${CARD}<a class="rn-tile" href="/bundles/5"><b id="tile">x</b></a>`);
    expect(itemAt($('.item-card-container'))).toEqual({ link: $('#hat'), id: 100, type: 'Asset' });
    expect(itemAt($('#tile'))).toEqual({ link: $('.rn-tile'), id: 5, type: 'Bundle' });
  });

  it.each([
    ['a link that is no card', '<a class="x" href="/catalog/100">x</a>'],
    ['a card without a link', '<div class="item-card-container x"></div>'],
    ['a card that leads elsewhere', '<div class="item-card-container x"><a href="/games/100">x</a></div>'],
    ['item zero', '<div class="item-card-container x"><a href="/catalog/0">x</a></div>'],
    ['the avatar editor, where cards are switches', `<div class="avatar-item-list x">${CARD}</div>`],
  ])('is nothing for %s', (_, html) => {
    page(html);
    expect(itemAt($(html.includes('avatar-item-list') ? '#hat' : '.x'))).toBeNull();
  });

  it('is nothing outside of elements', () => {
    expect(itemAt(document)).toBeNull();
  });
});

describe('where something can be bought', () => {
  const places = (saleLocationType: string, universeIds: number[] | null = null) =>
    placesOf({ saleLocationType } as Item, universeIds && ({ universeIds } as Market));

  it.each([
    ['ShopAndAllExperiences', 'Marketplace and experiences'],
    ['ShopOnly', 'Only in the Marketplace'],
    ['ExperiencesDevApiOnly', 'Only in experiences'],
    ['NotApplicable', null],
    ['', null],
  ])('%s is %s', (type, words) => {
    expect(places(type)).toBe(words);
    expect(places(type, [])).toBe(words);
  });

  it('counts the experiences when they are named', () => {
    expect(places('ShopOnly', [1, 2, 3])).toBe('In experiences: 3');
  });
});

describe('what is known about the sale', () => {
  const facts = (entry: Partial<Item>, sales = 0) =>
    saleFacts(
      {
        totalQuantity: 0,
        itemRestrictions: [],
        unitsAvailableForConsumption: 0,
        offSaleDeadline: null,
        saleLocationType: '',
        ...entry,
      } as unknown as Item,
      sales ? ({ sales, universeIds: [], quantityLimitPerUser: 0 } as unknown as Market) : null,
    ).filter((fact) => fact !== null);

  it('says nothing when nothing is', () => {
    expect(facts({})).toEqual([]);
  });

  it('does not repeat that all copies are sold', () => {
    expect(facts({ totalQuantity: 10 }, 10).map((fact) => fact.label)).toEqual(['Copies']);
  });

  it('says how many were sold of something made without end', () => {
    expect(facts({}, 40)).toEqual([{ label: 'Sold', value: '40', hint: undefined }]);
  });

  it('says where it is for sale only while it is', () => {
    const where = { saleLocationType: 'ShopOnly', itemRestrictions: [] as string[] };
    expect(facts(where)).toEqual([{ label: 'For sale', value: 'Only in the Marketplace' }]);
    expect(facts({ ...where, isOffSale: true })).toEqual([]);
    expect(facts({ ...where, isOffSale: true, itemRestrictions: ['Limited'] })).toHaveLength(1);
  });

  it.each([
    ['on sale, away from its page', false, false, ['Copies', 'Still available']],
    ['on sale, on its page, where Roblox says it', false, true, []],
    ['off sale, away from its page', true, false, ['Copies']],
    ['off sale, on its page', true, true, ['Copies']],
  ])('says what is left only of what can be bought: %s', (_, isOffSale, onPage, labels) => {
    const entry = {
      totalQuantity: 100,
      unitsAvailableForConsumption: 5,
      isOffSale,
      itemRestrictions: [],
      offSaleDeadline: null,
      saleLocationType: '',
    } as unknown as Item;
    expect(saleFacts(entry, null, onPage).flatMap((fact) => (fact ? [fact.label] : []))).toEqual(labels);
  });

  it('says when it went off sale, and nothing for "never"', () => {
    const yesterday = Date.now() - 86_400_000;
    expect(facts({ offSaleDeadline: yesterday, isOffSale: true })).toEqual([
      { label: 'Last on sale', value: 'yesterday', hint: 'Jan 9, 2026' },
    ]);
    expect(facts({ offSaleDeadline: Date.parse('0001-01-01T00:00:00Z') })).toEqual([]);
  });
});

describe('the last time that one was sold', () => {
  it('is unknown without any sale', () => {
    expect(lastSoldFact([])).toBeNull();
    expect(lastSoldFact([{ date: 5, value: 0 }])).toBeNull();
  });

  it('is the last day in the list, with its price', () => {
    const fact = lastSoldFact([
      { date: Date.parse('2025-12-01T00:00:00Z'), value: 900 },
      { date: Date.parse('2026-01-07T00:00:00Z'), value: 1200 },
    ]);
    expect(fact).toMatchObject({ label: 'Last sold', hint: 'Average price on the last day with a sale' });
    // One group, so that it stays on one line.
    const value = (fact as Fact).value as HTMLElement;
    expect([value.className, ...[...value.children].map(textOf)]).toEqual(['rn-dated', 'Robux 1,200', 'Jan 7, 2026']);
  });
});

describe('the average of late', () => {
  const entry = (lowestResalePrice: number) =>
    ({ lowestResalePrice, itemRestrictions: ['Limited'], unitsAvailableForConsumption: 0 }) as unknown as Item;

  it('is nothing when there is none', () => {
    expect(averageFact(entry(5), 0)).toBeNull();
  });

  it('is compared with the price of today, when there is one', () => {
    expect(averageFact(entry(50), 100)).toMatchObject({ hint: '50% below average' });
    expect(averageFact(entry(150), 100)).toMatchObject({ hint: '50% above average' });
    // What a membership takes off is no bargain.
    const plus = { itemRestrictions: [], price: 80, discountInformation: { originalPrice: 100 } } as unknown as Item;
    expect(averageFact(plus, 100)).toMatchObject({ hint: '0% above average' });
    expect(averageFact(entry(0), 100)).toMatchObject({ hint: undefined });
  });
});

describe('peeking at items', () => {
  it('says when something without a limit was last on sale, and for how much', async () => {
    const market = [{ collectibleItemId: 'abc-123', offSaleDeadline: '2026-01-05T12:00:00Z' }];
    const entry = { isOffSale: true, itemRestrictions: [], totalQuantity: 0, price: 250, lowestResalePrice: 0 };
    const { roblox } = await look(entry, { [MARKET]: market });
    expect(read()).toEqual(expect.arrayContaining(['Last price: Robux 250', 'Last on sale: 5 days ago']));
    expect(roblox.to(HISTORY)).toEqual([]);
  });

  it('says when a limited item was last sold', async () => {
    const sold = { ...SALES, priceDataPoints: [{ value: 4200, date: '2026-01-08T00:00:00Z' }] };
    await look({}, { [HISTORY]: sold });
    expect(read()).toContain('Last sold: Robux 4,200Jan 8, 2026');
  });

  it('shows what is behind a limited item', async () => {
    const entry = {
      description: 'A very fine hat.',
      taxonomy: [{ taxonomyName: 'Accessories' }],
      bundledItems: [
        { id: 1, type: 'Asset' },
        { id: 2, type: 'UserOutfit' },
      ],
    };
    const { errors } = await look(entry);
    expect(textOf($('.rn-peek strong'))).toBe('Fine Hat');
    expect(textOf($('.rn-peek > p'))).toBe('By Roblox · Accessories');
    expect(textOf($('.rn-peek-about'))).toBe('A very fine hat.');
    expect(read()).toEqual([
      'Price: Robux 5,000',
      'Average sale: Robux 4,000',
      'Favorites: 12.3K',
      'Created: 6 years ago',
      'Pieces: 1',
      'Copies: 2,000',
      'Sold: 500',
    ]);
    expect(errors).toEqual([]);
  });

  it('says how many new copies are left', async () => {
    await look({ unitsAvailableForConsumption: 15 });
    expect(read()).toContain('Still available: 15');
    expect(read()).toContain('Price: Robux 1,000');
  });

  it('asks nothing more about something made without end', async () => {
    const { roblox } = await look({ itemRestrictions: [], totalQuantity: 0, lowestResalePrice: 0, itemCreatedUtc: null });
    expect(textOf($('.rn-peek > p'))).toBe('By Roblox');
    expect($$('.rn-peek-about')).toHaveLength(0);
    expect(read()).toEqual(['Price: Robux 1,000', 'Favorites: 12.3K']);
    expect(roblox.to(MARKET)).toEqual([]);
    expect(roblox.to(HISTORY)).toEqual([]);
  });

  it('asks nothing more without the number that the sales go by', async () => {
    const { roblox } = await look({ collectibleItemId: null });
    expect(roblox.to(MARKET)).toEqual([]);
    expect(roblox.to(HISTORY)).toEqual([]);
  });

  it('asks for no average of copies that are not sold on', async () => {
    const { roblox } = await look({ itemRestrictions: [] });
    expect(roblox.to(MARKET)).toHaveLength(1);
    expect(roblox.to(HISTORY)).toEqual([]);
  });

  it('keeps what there is when the sales cannot be had', async () => {
    const { errors } = await look({}, { [MARKET]: status(500), [HISTORY]: status(500) });
    expect(read()[0]).toBe('Price: Robux 5,000');
    expect(read().join()).not.toMatch(/Average|Sold:/);
    expect(errors).toEqual([]);
  });

  it.each([
    ['free', { price: 0 }, 'Price: Free'],
    ['off sale without a price before', { isOffSale: true, price: null }, 'Price: Off sale'],
    ['off sale', { isOffSale: true, price: 250 }, 'Last price: Robux 250'],
    ['off sale and was free', { isOffSale: true, price: 0 }, 'Last price: Free'],
  ])('says the price of something %s', async (_, entry, words) => {
    await look({ itemRestrictions: [], lowestResalePrice: 0, ...entry });
    expect(read()[0]).toBe(words);
  });

  it('asks for a bundle as a bundle', async () => {
    page('<div class="item-card-container"><a id="set" href="/bundles/100/Set">Set</a></div>');
    const { roblox } = await run('itemPeek', PAGE, routes());
    hover($('#set'));
    await rest();
    expect(roblox.to(DETAILS)[0]?.url.searchParams.get('itemType')).toBe('Bundle');
  });

  it('shows nothing when the item cannot be had', async () => {
    const { errors } = await look({}, { [DETAILS]: status(500) });
    expect($$('.rn-peek')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('keeps hostile words as text', async () => {
    const words = '<img src=x onerror=alert(1)>';
    await look({ name: words, description: words, creatorName: words });
    expect(textOf($('.rn-peek strong'))).toBe(words);
    expect(textOf($('.rn-peek-about'))).toBe(words);
    expect($$('.rn-peek img')).toHaveLength(0);
  });
});
