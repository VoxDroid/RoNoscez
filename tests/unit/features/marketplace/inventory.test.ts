import { describe, expect, it, vi } from 'vitest';
import { sortThings } from '../../../../src/features/marketplace/inventory.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { item, pause, read, saveElsewhere } from './fixtures.ts';

const CATEGORIES = 'inventory /v1/users/42/categories';
const list = (id: number) => `inventory /v2/users/42/inventory/${id}`;
const MANY = 'catalog /v1/catalog/items/details';
const thing = (assetId: number, assetName: string, day: number) => ({ assetId, assetName, created: `2026-01-0${day}T12:00:00Z` });
const category = (displayName: string, ...kinds: [number, string][]) => ({
  displayName,
  items: kinds.map(([id, name]) => ({ id, displayName: name, type: 'AssetType' })),
});

/** What the catalog says about each: one is free, one off sale, one limited, and one is unknown to it. */
const PRICES: Record<number, Record<string, unknown>> = {
  1: { price: 0, lowestResalePrice: 0, itemRestrictions: [] },
  2: { price: 75, lowestResalePrice: 0, isOffSale: true, itemRestrictions: [] },
  3: { price: 10, lowestResalePrice: 1500, itemRestrictions: ['Limited'] },
};

type Asked = { body: unknown };
const askedFor = (call: Asked) => (call.body as { items: { id: number }[] }).items.map(({ id }) => id);
const prices = (call: Asked) => ({
  data: askedFor(call).flatMap((id) => (PRICES[id] ? [item({ id, itemType: 'Asset', ...PRICES[id] })] : [])),
});

const ROUTES = {
  [CATEGORIES]: {
    categories: [
      category('Accessories', [8, 'Head'], [42, 'Face']),
      category('Hair', [41, 'Hair']),
      category('Art', [13, 'Decals']),
    ],
  },
  [list(8)]: { data: [thing(1, 'Red Hat', 1), thing(2, 'Blue Hat', 3)] },
  [list(42)]: { data: [thing(5, 'Smile', 4)] },
  [list(41)]: { data: [thing(3, 'Curls', 2)] },
  [list(13)]: { data: [thing(4, 'Poster', 4)] },
  [MANY]: prices,
};

/** A promise that is answered when the test says so. */
function later() {
  let give: (value: unknown) => void = () => undefined;
  const promise = new Promise((resolve) => (give = resolve));
  return { promise, give };
}

const view = () => $('.rn-inventory');
const tiles = () => $$<HTMLAnchorElement>('.rn-inventory .rn-tile');
const names = () => $$('.rn-inventory .rn-tile-name').map(textOf);
const said = () => tiles().map((tile) => textOf($('.rn-tile-numbers', tile)));
const count = () => textOf($('.rn-inventory > [role=status]'));
const numbers = () => read('.rn-inventory');
const chips = (row = 0) => $$('.rn-chip', $$('.rn-inventory .rn-chips')[row]);
const chipTexts = (row = 0) => [...chips(row)].map((chip) => [textOf(chip), chip.getAttribute('aria-pressed')]);
const chip = (name: string) => $(`.rn-inventory .rn-chip[data-name="${name}"]`);
const kinds = () => $('.rn-inventory .rn-chips-more');
const box = () => byName<HTMLInputElement>('Search this inventory', $('.rn-inventory-bar'));
const hidden = () => document.documentElement.hasAttribute('data-rn-inventory');
const press = () => byName('Show everything').click();

function type(text: string) {
  box().value = text;
  box().dispatchEvent(new Event('input'));
}

async function start(routes: Record<string, unknown> = {}) {
  page('<div id="inventory-container"><h1>Inventory</h1><div class="assets-explorer-main-content">Roblox</div></div>');
  const running = await run('inventorySearch', 'https://www.roblox.com/users/42/inventory', { ...ROUTES, ...routes });
  await vi.waitFor(() => expect($$('.rn-inventory-bar')).toHaveLength(1));
  return running;
}

/** Shows everything, and waits until the prices are there too. */
async function open(routes: Record<string, unknown> = {}) {
  const running = await start(routes);
  press();
  await vi.waitFor(() => expect($$('.rn-inventory .rn-wait')).toHaveLength(0));
  await vi.waitFor(() => expect($$('.rn-inventory .rn-facts')).toHaveLength(1));
  return running;
}

describe('the inventory on the page', () => {
  it.each([
    ['somebody hides theirs', status(403), 0],
    ['everybody may look', { data: [] }, 1],
    ['Roblox cannot say', status(500), 1],
  ])('is there or not when %s', async (_, answer, bars) => {
    page('<div id="inventory-container"><h1>Inventory</h1></div>');
    const { errors } = await run('inventorySearch', 'https://www.roblox.com/users/42/inventory', {
      ...ROUTES,
      'inventory /v1/users/42/assets/collectibles': answer,
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect($$('.rn-inventory-bar')).toHaveLength(bars);
    expect(errors).toEqual([]);
  });

  it('stands under the heading, and only asks whether it may be seen before somebody comes near', async () => {
    const { roblox, errors } = await start();
    expect($('#inventory-container h1').nextElementSibling).toBe($('.rn-inventory-bar'));
    expect($('.rn-inventory-bar').nextElementSibling).toBe(view());
    expect(view().hidden).toBe(true);
    expect(hidden()).toBe(false);
    expect(byName('Show everything').getAttribute('aria-expanded')).toBe('false');
    await pause(10);
    expect(roblox.calls.map((call) => call.url.pathname)).toEqual(['/v1/users/42/assets/collectibles']);
    expect(errors).toEqual([]);
  });

  it('is on your own inventory as the menu opens it, without a number in the address', async () => {
    signIn(42);
    page('<div id="inventory-container"><h1>Inventory</h1></div>');
    const { roblox } = await run('inventorySearch', 'https://www.roblox.com/users/inventory', ROUTES);
    await vi.waitFor(() => expect($$('.rn-inventory-bar')).toHaveLength(1));
    press();
    await vi.waitFor(() => expect(roblox.to(CATEGORIES)).toHaveLength(1));
  });

  it('is not there without a number when nobody is signed in', async () => {
    page('<div id="inventory-container"><h1>Inventory</h1></div>');
    const { errors } = await run('inventorySearch', 'https://www.roblox.com/users/inventory', ROUTES);
    await pause(10);
    expect($$('.rn-inventory-bar')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it.each(['pointerenter', 'focusin'])('reads once on %s, and shows nothing yet', async (event) => {
    const { roblox } = await start();
    $('.rn-inventory-bar').dispatchEvent(new Event(event));
    $('.rn-inventory-bar').dispatchEvent(new Event(event));
    await vi.waitFor(() => expect(roblox.to(MANY)).toHaveLength(1));
    expect(roblox.to(CATEGORIES)).toHaveLength(1);
    expect(view().hidden).toBe(true);
    expect(hidden()).toBe(false);
    press();
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    expect(roblox.to(CATEGORIES)).toHaveLength(1);
  });

  it('shows everything to wear, the newest first, with what each costs and since when', async () => {
    const { roblox, errors } = await open();
    expect(names()).toEqual(['Smile', 'Blue Hat', 'Curls', 'Red Hat']);
    expect(count()).toBe('4 of 4');
    expect(said()).toEqual(['', 'Off sale', 'Robux 1,500', 'Free']);
    expect($$('.rn-inventory .rn-tile small').map(textOf)).toEqual([
      'Since Jan 4, 2026',
      'Since Jan 3, 2026',
      'Since Jan 2, 2026',
      'Since Jan 1, 2026',
    ]);
    expect(tiles()[1]?.getAttribute('href')).toBe('/catalog/2/item');
    expect(numbers()).toEqual([
      ['Items in all', '4'],
      ['Costs today', 'Robux 1,500'],
      ['Still for sale', '2'],
      ['Limited', '1'],
      ['First item', 'Jan 1, 2026'],
    ]);
    // Things for making experiences are not worn.
    expect(roblox.to(list(13))).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('hides what Roblox shows while it is open, and gives it back', async () => {
    await open();
    expect(view().hidden).toBe(false);
    expect(hidden()).toBe(true);
    const back = byName('Back to one kind at a time');
    expect(back.getAttribute('aria-expanded')).toBe('true');
    back.click();
    expect(view().hidden).toBe(true);
    expect(hidden()).toBe(false);
    expect(byName('Show everything').getAttribute('aria-expanded')).toBe('false');
  });

  it('opens as soon as something is looked for', async () => {
    await start();
    type('  HAT ');
    await vi.waitFor(() => expect(names()).toEqual(['Blue Hat', 'Red Hat']));
    expect(hidden()).toBe(true);
    expect(count()).toBe('2 of 4');
    type('zzz');
    await vi.waitFor(() => expect(textOf($('.rn-inventory .rn-empty'))).toBe('Nothing matches your search.'));
    expect(count()).toBe('0 of 4');
    type('');
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    expect($$('.rn-inventory .rn-empty')).toHaveLength(0);
  });

  it('forgets what was looked for when it goes back to what Roblox shows', async () => {
    await open();
    chip('Accessories').click();
    chip('Head').click();
    type('hat');
    await vi.waitFor(() => expect(count()).toBe('2 of 4'));
    choose('Availability', 'off');
    choose('Sort by', 'name');
    byName('Back to one kind at a time').click();
    expect(box().value).toBe('');
    expect(byName<HTMLSelectElement>('Availability').value).toBe('any');
    // The order hides nothing.
    expect(byName<HTMLSelectElement>('Sort by').value).toBe('name');
    press();
    expect(count()).toBe('4 of 4');
    expect(chipTexts().map(([, pressed]) => pressed)).toEqual(['false', 'false']);
    expect(kinds().hidden).toBe(true);
  });

  it('sorts by age, name and price', async () => {
    await open();
    choose('Sort by', 'oldest');
    expect(names()).toEqual(['Red Hat', 'Curls', 'Blue Hat', 'Smile']);
    choose('Sort by', 'name');
    expect(names()).toEqual(['Blue Hat', 'Curls', 'Red Hat', 'Smile']);
    // Nobody can buy the last two, so the newer one of them comes first.
    choose('Sort by', 'dearest');
    expect(names()).toEqual(['Curls', 'Red Hat', 'Smile', 'Blue Hat']);
  });

  it.each([
    ['sale', ['Curls', 'Red Hat']],
    ['off', ['Blue Hat']],
    ['limited', ['Curls']],
    ['any', ['Smile', 'Blue Hat', 'Curls', 'Red Hat']],
  ])('filters by availability: %s', async (state, expected) => {
    await open();
    choose('Availability', state);
    expect(names()).toEqual(expected);
  });

  it('shows names and counts before the prices, and leaves the tiles and the focus where they are', async () => {
    const late = later();
    await start({ [MANY]: () => late.promise });
    press();
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    expect(said()).toEqual(['', '', '', '']);
    expect($$('.rn-inventory .rn-wait')).toHaveLength(3);
    const before = tiles();
    before[2]?.focus();
    // What is on sale is not known yet, so nothing is not the same as none.
    choose('Availability', 'sale');
    expect(names()).toEqual([]);
    expect($$('.rn-inventory .rn-skeleton')).toHaveLength(1);
    expect($$('.rn-inventory .rn-empty')).toHaveLength(0);
    choose('Availability', 'any');
    tiles()[2]?.focus();
    late.give(prices({ body: { items: [1, 2, 3].map((id) => ({ id })) } }));
    await vi.waitFor(() => expect(said()).toEqual(['', 'Off sale', 'Robux 1,500', 'Free']));
    expect(tiles()).toEqual(before);
    expect(document.activeElement).toBe(before[2]);
  });

  it('keeps the focus on a tile while more kinds come in', async () => {
    const late = later();
    await start({ [list(41)]: () => late.promise });
    press();
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    const smile = tiles()[0] as HTMLAnchorElement;
    smile.focus();
    late.give({ data: [thing(3, 'Curls', 2)] });
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    expect(document.activeElement).toBe(smile);
  });

  it('leaves out the numbers about prices when Roblox does not tell them, and says why', async () => {
    const { errors } = await open({ [MANY]: status(500) });
    expect(numbers()).toEqual([
      ['Items in all', '4'],
      ['First item', 'Jan 1, 2026'],
    ]);
    expect(names()).toHaveLength(4);
    expect(said()).toEqual(['', '', '', '']);
    choose('Availability', 'off');
    // What is on sale is not known, so it is not said that nothing is.
    expect($$('.rn-inventory .rn-empty').map(textOf)).toEqual(['Something went wrong. Try again in a moment.Try again']);
    expect(tiles()).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('keeps names that look like markup as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await open({
      [CATEGORIES]: { categories: [category(name, [8, name], [42, 'Face'])] },
      [list(8)]: { data: [thing(1, name, 1)] },
      'thumbnails /v1/batch': { data: [] },
    });
    expect(names()).toContain(name);
    chip(name.replaceAll('"', '\\"')).click();
    expect(chipTexts(1)).toContainEqual([`${name}1`, 'false']);
    expect($$('.rn-inventory img')).toHaveLength(0);
  });
});

describe('the chips for groups and kinds', () => {
  it('counts what is in each, and shows the kinds inside of a group that has several', async () => {
    await open();
    expect(chipTexts()).toEqual([
      ['Accessories3', 'false'],
      ['Hair1', 'false'],
    ]);
    expect(kinds().hidden).toBe(true);
    const accessories = chip('Accessories');
    accessories.focus();
    accessories.click();
    expect(chip('Accessories')).toBe(accessories);
    expect(document.activeElement).toBe(accessories);
    expect(accessories.getAttribute('aria-pressed')).toBe('true');
    expect(names()).toEqual(['Smile', 'Blue Hat', 'Red Hat']);
    expect(kinds().hidden).toBe(false);
    expect(chipTexts(1)).toEqual([
      ['Face1', 'false'],
      ['Head2', 'false'],
    ]);
    chip('Head').click();
    expect(names()).toEqual(['Blue Hat', 'Red Hat']);
    expect(count()).toBe('2 of 4');
    chip('Head').click();
    expect(names()).toHaveLength(3);
  });

  it('lets go of a kind together with its group', async () => {
    await open();
    chip('Accessories').click();
    chip('Face').click();
    expect(names()).toEqual(['Smile']);
    chip('Hair').click();
    expect(names()).toEqual(['Curls']);
    expect(kinds().hidden).toBe(true);
    expect(chips(1)).toHaveLength(0);
    chip('Accessories').click();
    expect(names()).toHaveLength(3);
    chip('Accessories').click();
    expect(names()).toHaveLength(4);
  });

  it('says the whole name of a chip that is cut short', async () => {
    await open();
    chip('Accessories').click();
    expect([chip('Accessories').title, $('.rn-chip', kinds()).title]).toEqual(['Accessories', expect.stringMatching(/\S/)]);
  });

  it('counts only what fits the search, and can still be let go of when nothing does', async () => {
    await open();
    chip('Accessories').click();
    type('curls');
    await vi.waitFor(() => expect(names()).toEqual([]));
    expect(chipTexts()).toEqual([
      ['Accessories0', 'true'],
      ['Hair1', 'false'],
    ]);
    expect(chip('Accessories').hasAttribute('data-none')).toBe(true);
    chip('Accessories').click();
    expect(names()).toEqual(['Curls']);
  });

  it('keeps the chips in order, and the focus, when another group comes in', async () => {
    const late = later();
    await start({ [list(8)]: { data: [] }, [list(42)]: () => late.promise });
    press();
    await vi.waitFor(() => expect(names()).toEqual(['Curls']));
    const hair = chip('Hair');
    hair.focus();
    late.give({ data: [thing(5, 'Smile', 4)] });
    await vi.waitFor(() => expect(chips()).toHaveLength(2));
    expect(chipTexts().map(([text]) => text)).toEqual(['Accessories1', 'Hair1']);
    expect(document.activeElement).toBe(hair);
  });
});

describe('a big inventory', () => {
  const many = Array.from({ length: 100 }, (_, index) => thing(index + 10, `Hat ${index}`, 1));

  it('grows in steps, with the focus on the first new one', async () => {
    await open({ [list(8)]: { data: many } });
    expect(names()).toHaveLength(48);
    byName('Show more').click();
    expect(names()).toHaveLength(96);
    expect(document.activeElement).toBe(tiles()[48]);
    byName('Show more').click();
    expect(names()).toHaveLength(102);
    expect(() => byName('Show more')).toThrow();
    choose('Sort by', 'name');
    expect(names()).toHaveLength(48);
  });

  it('counts every copy of the same thing, and asks for its price once', async () => {
    const { roblox } = await open({ [list(41)]: { data: [thing(3, 'Curls', 2), thing(3, 'Curls', 2)] } });
    expect(names().filter((name) => name === 'Curls')).toHaveLength(2);
    expect(count()).toBe('5 of 5');
    expect(numbers()[1]).toEqual(['Costs today', 'Robux 3,000']);
    expect(askedFor(roblox.to(MANY)[0] as Asked).toSorted()).toEqual([1, 2, 3, 5]);
  });

  it('reads a kind once that is named in two places', async () => {
    const twice = [category('Accessories', [8, 'Head']), category('Heads', [8, 'Head'])];
    const { roblox } = await open({ [CATEGORIES]: { categories: twice } });
    expect(roblox.to(list(8))).toHaveLength(1);
    expect(count()).toBe('2 of 2');
  });

  it('says when it stopped before the end', async () => {
    let turn = 0;
    await open({ [list(41)]: () => ({ data: [thing(100 + turn, 'Curls', 2)], nextPageCursor: `c${++turn}` }) });
    expect(count()).toBe('23 of 23+');
    expect(numbers()[0]).toEqual(['Items in all', '23+']);
    // What was not read could cost something too.
    await vi.waitFor(() => expect(numbers()[1]?.[1]).toMatch(/\d\+$/));
  });
});

describe('prices that Roblox refuses', () => {
  /** 150 things, whose prices take two requests. */
  const many = Array.from({ length: 148 }, (_, index) => thing(index + 1000, `Hat ${index}`, 1));
  const onSale = (call: Asked) => ({
    data: askedFor(call).map((id) => item({ id, itemType: 'Asset', price: 5, lowestResalePrice: 0, itemRestrictions: [] })),
  });
  /** Answers the first request, and no later one until the test says so. */
  const refusing = () => {
    const answers = { left: 1 };
    const route = (call: Asked) => (answers.left-- > 0 ? onSale(call) : status(500));
    return { answers, routes: { [list(8)]: { data: many }, [MANY]: route } };
  };
  const problem = () => textOf(document.querySelector('.rn-inventory [role=alert]'));

  it('keeps those that it told, and asks for the rest only', async () => {
    const { answers, routes } = refusing();
    const { roblox } = await open(routes);
    expect(problem()).toBe('Something went wrong. Try again in a moment.Try again');
    expect(askedFor(roblox.to(MANY)[0] as Asked)).toHaveLength(100);
    expect(said().filter((price) => price === 'Robux 5').length).toBeGreaterThan(40);
    expect(numbers().slice(1, 3)).toEqual([
      ['Costs today', 'Robux 500+'],
      ['Still for sale', '100+'],
    ]);
    expect(textOf($('.rn-inventory .rn-fact .rn-amount'))).toBe('Robux 500+');
    choose('Availability', 'sale');
    expect(count()).toBe('100 of 150');
    choose('Availability', 'off');
    expect($$('.rn-inventory .rn-empty')).toHaveLength(1);
    expect(tiles()).toHaveLength(0);

    answers.left = 1;
    const before = roblox.to(MANY).length;
    byName('Try again').focus();
    byName('Try again').click();
    // The keyboard stays where the button was, and not at the start of the page.
    expect(document.activeElement).toBe([...chips(0)].at(-1));
    expect($$('.rn-inventory .rn-skeleton')).toHaveLength(1);
    await vi.waitFor(() => expect(textOf($('.rn-inventory .rn-empty'))).toBe('Nothing matches your search.'));
    expect(problem()).toBe('');
    expect(askedFor(roblox.to(MANY)[before] as Asked)).toHaveLength(50);
    expect(numbers()[2]).toEqual(['Still for sale', '150']);
  });

  it('leaves the focus alone when a press does not take it', async () => {
    const { answers, routes } = refusing();
    await open(routes);
    answers.left = 1;
    box().focus();
    byName('Try again').click();
    expect(document.activeElement).toBe(box());
    await vi.waitFor(() => expect(problem()).toBe(''));
  });

  it('are not asked about again once the page is left', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const running = await start({ [MANY]: () => new Promise((resolve) => (answer = resolve)) });
    press();
    await vi.waitFor(() => expect(running.roblox.to(MANY)).toHaveLength(1));
    running.stop();
    answer(status(500));
    await pause(10);
    expect(running.errors).toEqual([]);
  });
});

describe('an inventory that cannot be shown', () => {
  it('says when there is nothing in it', async () => {
    const none = { data: [] };
    const { roblox } = await start({ [list(8)]: none, [list(42)]: none, [list(41)]: none });
    press();
    await vi.waitFor(() => expect(textOf($('.rn-inventory .rn-empty'))).toBe('There is nothing in here, or it is private.'));
    choose('Sort by', 'name');
    expect(textOf($('.rn-inventory .rn-empty'))).toBe('There is nothing in here, or it is private.');
    expect(roblox.to(MANY)).toHaveLength(0);
  });

  it('says when it is private', async () => {
    const { errors } = await start({ [CATEGORIES]: status(403) });
    press();
    await vi.waitFor(() => expect(textOf($('.rn-inventory [role=alert] p'))).toBe('Roblox does not share this with you.'));
    expect($$('.rn-inventory [role=alert] button')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes away what was there when a kind fails, and counts nothing twice on the next try', async () => {
    let broken = true;
    const late = later();
    await start({ [list(41)]: () => (broken ? late.promise : { data: [thing(3, 'Curls', 2)] }) });
    press();
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    late.give(status(500));
    await vi.waitFor(() => expect($$('.rn-inventory [role=alert]')).toHaveLength(1));
    expect(names()).toEqual([]);
    expect($$('.rn-inventory .rn-fact, .rn-inventory .rn-chip')).toHaveLength(0);
    expect(count()).toBe('');
    broken = false;
    byName('Try again').click();
    await vi.waitFor(() => expect(count()).toBe('4 of 4'));
    expect(names()).toEqual(['Smile', 'Blue Hat', 'Curls', 'Red Hat']);
    expect(chipTexts().map(([text]) => text)).toEqual(['Accessories3', 'Hair1']);
    expect($$('.rn-inventory [role=alert]')).toHaveLength(0);
  });

  it('asks for no more pages of the other kinds once one has failed', async () => {
    const late = later();
    const { roblox } = await start({ [list(8)]: () => late.promise, [list(41)]: status(500) });
    press();
    await vi.waitFor(() => expect($$('.rn-inventory [role=alert]')).toHaveLength(1));
    late.give({ data: [thing(1, 'Red Hat', 1)], nextPageCursor: 'more' });
    await pause(20);
    expect(roblox.to(list(8))).toHaveLength(1);
    expect(names()).toEqual([]);
  });

  it('leaves Roblox alone after a failure, until somebody presses', async () => {
    const { roblox } = await start({ [list(41)]: status(500) });
    press();
    await vi.waitFor(() => expect($$('.rn-inventory [role=alert]')).toHaveLength(1));
    const asked = roblox.calls.length;
    $('.rn-inventory-bar').dispatchEvent(new Event('pointerenter'));
    await pause(20);
    expect(roblox.calls).toHaveLength(asked);
  });

  it('is quiet when turned off while Roblox is answering', async () => {
    const late = later();
    const { errors } = await start({ [list(41)]: () => late.promise });
    press();
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    await saveElsewhere({ settings: { inventorySearch: { on: false } } });
    late.give({ data: [thing(3, 'Curls', 2)] });
    await pause(20);
    expect($$('.rn-inventory, .rn-inventory-bar')).toHaveLength(0);
    expect(hidden()).toBe(false);
    expect(errors).toEqual([]);
  });
});

describe('heads and bodies', () => {
  it('are bundles, with a list, a page and a picture of their own, and no date', async () => {
    const bundles = { displayName: 'Bundles', items: [{ id: 8, displayName: 'Body Parts', type: 'Bundle' }] };
    const { errors } = await open({
      [CATEGORIES]: { categories: [category('Accessories', [8, 'Head']), bundles] },
      [list(8)]: { data: [thing(1, 'Red Hat', 1)] },
      'catalog /v1/users/42/bundles/8': { data: [{ id: 1, name: 'Knight' }] },
      [MANY]: (call: Asked) => ({
        data: (call.body as { items: { id: number; itemType: string }[] }).items.map(({ id, itemType }) =>
          item({ id, itemType, price: itemType === 'Bundle' ? 300 : 5, lowestResalePrice: 0, itemRestrictions: [] }),
        ),
      }),
    });
    expect(names()).toEqual(['Red Hat', 'Knight']);
    expect(said()).toEqual(['Robux 5', 'Robux 300']);
    expect(tiles().map((tile) => tile.getAttribute('href'))).toEqual(['/catalog/1/item', '/bundles/1/item']);
    expect($$('small', tiles()[1])).toHaveLength(0);
    expect(chipTexts()).toEqual([
      ['Accessories1', 'false'],
      ['Bundles1', 'false'],
    ]);
    expect(errors).toEqual([]);
  });

  it('are all that somebody has, and nothing says since when', async () => {
    await open({
      [CATEGORIES]: { categories: [{ displayName: 'Bundles', items: [{ id: 1, displayName: 'Body Parts', type: 'Bundle' }] }] },
      'catalog /v1/users/42/bundles/1': { data: [{ id: 1, name: 'Knight' }] },
    });
    expect(textOf($('.rn-inventory .rn-facts'))).not.toContain('First item');
  });
});

describe('sortThings', () => {
  const owned = (assetName: string, created: number | null) => ({
    assetId: created ?? 0,
    assetName,
    created,
    type: 'Asset' as const,
  });
  const three = [owned('B', 1), owned('A', 2), owned('C', 3)];

  it('leaves the list it was given as it was', () => {
    expect(sortThings(three, 'name').map((entry) => entry.assetName)).toEqual(['A', 'B', 'C']);
    expect(three.map((entry) => entry.assetName)).toEqual(['B', 'A', 'C']);
  });

  it('puts what has no date last, whichever way they are sorted', () => {
    const all = [owned('None', null), ...three, owned('Neither', null)];
    expect(sortThings(all, 'newest').map((entry) => entry.assetName)).toEqual(['C', 'A', 'B', 'None', 'Neither']);
    expect(sortThings(all, 'oldest').map((entry) => entry.assetName)).toEqual(['B', 'A', 'C', 'None', 'Neither']);
  });

  it('takes the newer one first where nothing has a price', () => {
    expect(sortThings(three, 'dearest').map((entry) => entry.assetName)).toEqual(['C', 'A', 'B']);
  });
});
