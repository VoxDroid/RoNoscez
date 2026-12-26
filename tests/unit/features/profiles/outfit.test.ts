import { describe, expect, it, vi } from 'vitest';
import type { Item } from '../../../../src/api/items.ts';
import { setWorth } from '../../../../src/core/worth.ts';
import { byKind, outfitCost } from '../../../../src/features/profiles/outfit.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/users/42/profile';
const AVATAR = 'avatar /v2/avatar/users/42/avatar';
const DETAILS = 'catalog /v1/catalog/items/details';
const HTML = '<div class="profile-currently-wearing"><h2>Currently Wearing</h2></div>';

const item = (id: number, name: string, price: number | null, extra: Record<string, unknown> = {}) => ({
  id,
  itemType: 'Asset',
  name,
  price,
  ...extra,
});

const worn = (...ids: number[]) => ({ assets: ids.map((id) => ({ id, name: `I${id}`, assetType: { name: 'Hat' } })) });

const FOUR = [
  item(1, 'Off', 999, { isOffSale: true }),
  item(2, 'Cheap', 250),
  item(3, 'Gift', 0),
  item(4, 'Limited', null, { isOffSale: true, lowestResalePrice: 1000 }),
  item(5, 'Hidden', null),
];

const settle = () => new Promise((resolve) => setTimeout(resolve));
const facts = () => $$('dialog .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))]);
const rows = () => $$('dialog article').map((row) => [textOf($('a', row)), textOf(row.lastElementChild)]);
const button = () => $<HTMLButtonElement>('.profile-currently-wearing button');

async function open(items: unknown[] = FOUR, routes: Record<string, unknown> = {}) {
  page(HTML);
  return run('outfitValue', WHERE, { [AVATAR]: worn(1, 2, 3, 4, 5), [DETAILS]: { data: items }, ...routes });
}

async function ready(items?: unknown[]) {
  const running = await open(items);
  await vi.waitFor(() => expect($$('.profile-currently-wearing button')).toHaveLength(1));
  return running;
}

describe('outfitCost', () => {
  const priced = (price: number | null, isOffSale = false, lowestResalePrice = 0) =>
    ({ price, isOffSale, lowestResalePrice, itemRestrictions: [] as string[] }) as Item;

  it('adds what can be bought today and counts the rest', () => {
    expect(outfitCost([priced(10), priced(0), priced(null), priced(99, true), priced(99, true, 5)])).toEqual({
      total: 15,
      unavailable: 2,
    });
    expect(outfitCost([])).toEqual({ total: 0, unavailable: 0 });
  });
});

describe('items by kind', () => {
  const thing = (name: string, price: number | null, kind?: string) =>
    ({
      name,
      price,
      isOffSale: false,
      lowestResalePrice: 0,
      itemRestrictions: [] as string[],
      taxonomy: kind ? [{ taxonomyName: kind }, { taxonomyName: 'Narrower' }] : [],
    }) as unknown as Item;
  const read = (items: Item[]) => byKind(items).map(([kind, list]) => [kind, list.map((item) => item.name)]);

  it('puts the dearest kind and the dearest item first, and those without a kind last', () => {
    expect(
      read([
        thing('loose', 9000),
        thing('cap', 5, 'Hats'),
        thing('crown', 500, 'Hats'),
        thing('sword', 600, 'Gear'),
        thing('nothing', null, 'Faces'),
        thing('other', 1),
      ]),
    ).toEqual([
      ['Gear', ['sword']],
      ['Hats', ['crown', 'cap']],
      ['Faces', ['nothing']],
      ['', ['loose', 'other']],
    ]);
  });

  it('puts what cannot be bought below what is free', () => {
    expect(read([thing('gone', null, 'Hats'), thing('gift', 0, 'Hats'), thing('lost', null, 'Hats')])).toEqual([
      ['Hats', ['gift', 'gone', 'lost']],
    ]);
    expect(byKind([])).toEqual([]);
  });
});

describe('outfit price', () => {
  it('puts the price under the heading and lists the items, dearest first', async () => {
    const { roblox, errors } = await ready();
    expect(textOf(button())).toBe('Outfit: 1,250 Robux');
    expect(button().title).toBe('Price of the items that are for sale, 3 of 5');
    expect($('.profile-currently-wearing h2 + .rn button')).toBe(button());
    expect(roblox.to(DETAILS)[0]?.body).toEqual({
      items: [1, 2, 3, 4, 5].map((id) => ({ itemType: 'Asset', id })),
    });

    button().click();
    expect(textOf($('dialog h2'))).toBe('Current outfit');
    expect(facts()).toEqual([
      ['Costs today', 'Robux 1,250'],
      ['Items', '5'],
      ['Off sale', '2'],
    ]);
    // A name that is cut off can be read in its hint.
    expect($$<HTMLAnchorElement>('dialog article a').every((link) => link.title === link.textContent)).toBe(true);
    expect(rows()).toEqual([
      ['Limited', 'Robux 1,000'],
      ['Cheap', 'Robux 250'],
      ['Gift', 'Free'],
      ['Off', 'Off sale'],
      ['Hidden', 'Off sale'],
    ]);
    expect($('dialog article a').getAttribute('href')).toBe('/catalog/4/item');
    expect(errors).toEqual([]);
  });

  it('lists them under the kind that Roblox names', async () => {
    const hat = { taxonomy: [{ taxonomyName: 'Hats' }] };
    const gear = { taxonomy: [{ taxonomyName: 'Gear' }] };
    await ready([item(1, 'Cap', 5, hat), item(2, 'Sword', 50, gear), item(3, 'Odd', 500), item(4, 'Crown', 100, hat)]);
    button().click();
    expect($$('dialog h3').map(textOf)).toEqual(['Hats', 'Gear']);
    expect(rows().map(([name]) => name)).toEqual(['Crown', 'Cap', 'Sword', 'Odd']);
    expect($$('dialog ul.rn-rows')).toHaveLength(3);
  });

  it('says in its hint what that is in money, also when this is known only later', async () => {
    await ready();
    const hint = 'Price of the items that are for sale, 3 of 5';
    expect(button().title).toBe(hint);
    for (const reading of ['pointerenter', 'focus']) {
      setWorth({ write: (amount) => `${reading} ${amount / 100}`, why: '' });
      button().dispatchEvent(new Event(reading));
      expect(button().title).toBe(`${hint}\n≈ ${reading} 12.5`);
    }
    setWorth(null);
    button().dispatchEvent(new Event('focus'));
    expect(button().title).toBe(hint);
  });

  it('counts one item as one', async () => {
    await ready([item(1, 'Hat', 5)]);
    expect(textOf(button())).toBe('Outfit: 5 Robux');
    expect(button().title).toBe('Price of the 1 item in this outfit');
  });

  it('calls an outfit of free items free', async () => {
    await ready([item(1, 'Gift', 0), item(2, 'Gift 2', 0)]);
    expect(textOf(button())).toBe('Outfit: Free');
  });

  // Nothing here can be had for nothing: none of it can be had at all.
  it('does not call an outfit free when none of it is for sale', async () => {
    await ready([item(1, 'Gone', 100, { isOffSale: true }), item(2, 'Lost', null)]);
    expect(textOf(button())).toBe('Outfit: Off sale');
    button().click();
    expect(facts()[0]).toEqual(['Costs today', 'Off sale']);
  });

  it('shows twenty rows at first and keeps a hostile name as text', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    await ready([item(1, hostile, 100), ...Array.from({ length: 20 }, (_, index) => item(index + 2, `I${index}`, 1))]);
    button().click();
    expect(rows()).toHaveLength(20);
    expect(rows()[0]?.[0]).toBe(hostile);
    expect($$('dialog article img')).toHaveLength(0);
    byName('Show more', $('dialog')).click();
    expect(rows()).toHaveLength(21);
  });

  it('asks the catalog nothing when nothing is worn', async () => {
    const { roblox, errors } = await open(FOUR, { [AVATAR]: { assets: [] } });
    await vi.waitFor(() => expect(roblox.to(AVATAR)).toHaveLength(1));
    await settle();
    expect(roblox.to(DETAILS)).toHaveLength(0);
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('adds nothing when the catalog knows none of the items', async () => {
    const { roblox, errors } = await open([{ id: 1 }]);
    await vi.waitFor(() => expect(roblox.to(DETAILS)).toHaveLength(1));
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('adds nothing and reports a failure', async () => {
    const { errors } = await open(FOUR, { [AVATAR]: status(500) });
    await vi.waitFor(() => expect(errors).toMatchObject([{ kind: 'server' }]));
    expect($$('.rn')).toHaveLength(0);
  });

  it('waits for the heading', async () => {
    const { roblox } = await run('outfitValue', WHERE, { [AVATAR]: worn(2), [DETAILS]: { data: [FOUR[1]] } });
    await settle();
    expect(roblox.calls).toHaveLength(0);
    page(HTML);
    await vi.waitFor(() => expect(textOf(button())).toBe('Outfit: 250 Robux'));
  });

  it('adds nothing when the page is left during a request', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open(FOUR, {
      [DETAILS]: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await vi.waitFor(() => expect(roblox.to(DETAILS)).toHaveLength(1));
    stop();
    answer({ data: FOUR });
    await settle();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the button and the dialog away when turned off', async () => {
    const { vault } = await ready();
    button().click();
    await vault.settings.update((saved) => ({ ...saved, outfitValue: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    expect(textOf($('.profile-currently-wearing'))).toBe('Currently Wearing');
  });
});
