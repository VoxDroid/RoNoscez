import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVault, type Watched } from '../../../../src/core/vault.ts';
import { changeOf } from '../../../../src/features/marketplace/watch.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { DETAILS, item, pause, saveElsewhere } from './fixtures.ts';

const ITEM = 'https://www.roblox.com/catalog/100/Fine-Hat';
const BUNDLE = 'https://www.roblox.com/bundles/100/Fine-Bundle';
const HOME = 'https://www.roblox.com/home';
const MARKET = 'https://www.roblox.com/catalog';
const MANY = 'catalog /v1/catalog/items/details';
const THUMBNAILS = 'thumbnails /v1/batch';
const ITEM_PAGE = '<div class="price-row-container"><div class="price-container-text">250</div></div>';
const HOME_PAGE = '<div class="friend-carousel-container"></div>';
const MARKET_PAGE = '<div class="catalog-header"></div>';
const NOW = Date.parse('2026-01-10T12:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

const watched = (id: number, price: number | null, extra: Partial<Watched> = {}): Watched => ({
  id,
  type: 'Asset',
  name: `Item ${id}`,
  full: true,
  price,
  at: Date.parse('2026-01-02T12:00:00Z'),
  ...extra,
});
const save = (...list: unknown[]) => saveElsewhere({ watched: list });
const stored = async () => ((await chrome.storage.local.get('watched'))['watched'] ?? []) as Watched[];
const turnOff = () => createVault(chrome.storage.local).settings.update((saved) => ({ ...saved, priceWatch: { on: false } }));

/** An item that costs this much today. Null is for one that is off sale. */
const costing = (price: number | null, extra: Record<string, unknown> = {}) =>
  item({ price, lowestResalePrice: 0, itemRestrictions: [], isOffSale: price === null, ...extra });
/** Answers about many items at once: what each costs now, by "type:id". Those without an entry are unknown to Roblox. */
const prices = (now: Record<string, number | null>) => ({
  [MANY]: (call: { body: unknown }) => ({
    data: (call.body as { items: { id: number; itemType: string }[] }).items.flatMap((wanted) => {
      const key = `${wanted.itemType}:${wanted.id}`;
      return key in now ? [costing(now[key] as number | null, wanted)] : [];
    }),
  }),
  [THUMBNAILS]: (call: { body: unknown }) => ({
    data: (call.body as { requestId: string; type: string; targetId: number }[]).map(({ requestId, type, targetId }) => ({
      requestId,
      state: 'Completed',
      imageUrl: `https://tr.rbxcdn.com/${type}/${targetId}`,
    })),
  }),
});

describe('what happened to a price', () => {
  it.each([
    [100, 100, null],
    [null, null, null],
    [0, 0, null],
    [100, 99, 'cheaper'],
    [100, 0, 'cheaper'],
    [0, 5, 'dearer'],
    [100, 101, 'dearer'],
    [100, null, 'gone'],
    [0, null, 'gone'],
    [null, 0, 'back'],
    [null, 100, 'back'],
  ])('from %s to %s is %s', (before, now, change) => {
    expect(changeOf(before, now)).toBe(change);
  });
});

describe('watching a price, on the page of an item', () => {
  const button = () => $<HTMLButtonElement>('.rn-watch-price button');
  const was = () => textOf(document.querySelector('.rn-watch-price .rn-was'));
  const toast = () => textOf(document.querySelector('.rn-toast'));

  async function open(entry: Record<string, unknown> = costing(250), where = ITEM) {
    page(ITEM_PAGE);
    const running = await run('priceWatch', where, { [DETAILS]: entry });
    await vi.waitFor(() => button());
    return running;
  }

  it('offers it below the price, with a button that says whether it is on', async () => {
    const { roblox, errors } = await open();
    expect($('.price-row-container').nextElementSibling).toBe($('.rn-watch-price'));
    expect(textOf(button())).toBe('Watch the price');
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(was()).toBe('');
    expect(roblox.calls.map((call) => call.url.href)).toEqual([
      'https://catalog.roblox.com/v1/catalog/items/100/details?itemType=Asset',
    ]);
    expect(errors).toEqual([]);
  });

  it('saves the price of today, and forgets it again', async () => {
    await open();
    button().click();
    await vi.waitFor(() => expect(textOf(button())).toBe('Watching the price'));
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(toast()).toBe('You will see here, on Home and in the Marketplace when the price of Fine Hat changes.');
    const [saved] = await stored();
    expect({ ...saved, at: 0 }).toEqual({ id: 100, type: 'Asset', name: 'Fine Hat', price: 250, at: 0, full: true });
    // The time of the press; waiting moves the made-up clock on a little.
    expect((saved?.at as number) - NOW).toBeLessThan(5000);

    button().click();
    await vi.waitFor(async () => expect(await stored()).toEqual([]));
    await vi.waitFor(() => expect(toast()).toBe('No longer watching Fine Hat'));
    expect(textOf(button())).toBe('Watch the price');
  });

  it.each([
    ['off sale', costing(null), null],
    ['free', costing(0), 0],
    ['sold by its owners for less', costing(250, { lowestResalePrice: 90 }), 90],
  ])('saves what it costs when it is %s', async (_, entry, price) => {
    await open(entry);
    button().click();
    await vi.waitFor(async () => expect((await stored()).map((saved) => saved.price)).toEqual([price]));
    // Nothing changed since a moment ago.
    expect(was()).toBe('');
  });

  it.each([
    ['cheaper', 300, costing(250), 'WasRobux 300'],
    ['dearer', 100, costing(250), 'WasRobux 100'],
    ['gone', 100, costing(null), 'WasRobux 100'],
    ['back', null, costing(250), 'WasOff sale'],
    ['free before', 0, costing(250), 'WasFree'],
    ['the same', 250, costing(250), ''],
    ['still off sale', null, costing(null), ''],
  ])('says what it cost when somebody began, if that is %s', async (_, before, now, text) => {
    await save(watched(100, before));
    await open(now);
    expect(textOf(button())).toBe('Watching the price');
    expect(was()).toBe(text);
    if (text) expect($('.rn-was').title).toBe('Jan 2, 2026');
  });

  it.each([
    ['full price', { full: true }, 100, { price: 100, discountInformation: { originalPrice: 125 } }, 'WasRobux 100'],
    ['full price', { full: true }, 100, { price: 80, discountInformation: { originalPrice: 100 } }, ''],
    // From before 0.3.0: what was paid then, next to what is paid now.
    ['paid price', { full: false }, 90, { price: 90, discountInformation: { originalPrice: 100 } }, ''],
    ['paid price', { full: false }, 90, { price: 80, discountInformation: { originalPrice: 100 } }, 'WasRobux 90'],
  ])('compares a %s only with one of its kind', async (_, kind, before, now, text) => {
    await save(watched(100, before, kind));
    await open(costing(250, now));
    expect(was()).toBe(text);
  });

  it('tells an asset and a bundle with the same number apart', async () => {
    await save(watched(100, 5, { type: 'Asset' }));
    await open(costing(250, { itemType: 'Bundle' }), BUNDLE);
    expect(textOf(button())).toBe('Watch the price');
    button().click();
    await vi.waitFor(async () => expect((await stored()).map((saved) => saved.type)).toEqual(['Bundle', 'Asset']));
    button().click();
    await vi.waitFor(async () => expect((await stored()).map((saved) => saved.type)).toEqual(['Asset']));
  });

  it('keeps five hundred, and lets the oldest go', async () => {
    await save(...Array.from({ length: 500 }, (_, index) => watched(index + 1000, 1)));
    await open();
    button().click();
    await vi.waitFor(async () => expect((await stored())[0]?.id).toBe(100));
    const ids = (await stored()).map((saved) => saved.id);
    expect(ids).toHaveLength(500);
    expect(ids).not.toContain(1499);
  });

  it('keeps the keyboard on the button when it is drawn anew', async () => {
    await open();
    button().focus();
    button().click();
    await vi.waitFor(() => expect(textOf(button())).toBe('Watching the price'));
    expect(document.activeElement).toBe(button());
  });

  it('takes the keyboard from nobody when another tab changes it', async () => {
    await open();
    await save(watched(100, 900));
    expect([textOf(button()), was()]).toEqual(['Watching the price', 'WasRobux 900']);
    expect(document.activeElement).toBe(document.body);
    await save();
    expect([textOf(button()), was()]).toEqual(['Watch the price', '']);
  });

  it('waits for the place in the page', async () => {
    const { roblox } = await run('priceWatch', ITEM, { [DETAILS]: costing(250) });
    await pause(10);
    expect(roblox.calls).toEqual([]);
    page(ITEM_PAGE);
    await vi.waitFor(() => button());
  });

  it('adds nothing and says why when the item cannot be read', async () => {
    page(ITEM_PAGE);
    const { errors } = await run('priceWatch', ITEM, { [DETAILS]: status(500) });
    await vi.waitFor(() => expect(errors).toMatchObject([{ kind: 'server' }]));
    expect($$('.rn')).toEqual([]);
  });

  it('adds nothing when it is turned off while the item is on its way', async () => {
    page(ITEM_PAGE);
    let late: (value: unknown) => void = () => undefined;
    const { roblox, errors } = await run('priceWatch', ITEM, {
      [DETAILS]: () => new Promise((resolve) => (late = resolve)),
    });
    await vi.waitFor(() => expect(roblox.to(DETAILS)).toHaveLength(1));
    await turnOff();
    late(costing(250));
    await pause(10);
    expect($$('.rn')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('takes its button away when turned off, and keeps what is watched', async () => {
    await save(watched(100, 900));
    await open();
    await turnOff();
    expect($$('.rn-watch-price')).toEqual([]);
    expect(await stored()).toHaveLength(1);
  });
});

describe('watched prices on Home and in the Marketplace', () => {
  const names = () => $$('.rn-watched .rn-tile-name').map(textOf);
  const numbers = () => $$('.rn-watched li').map((tile) => textOf(tile.querySelector('.rn-tile-numbers')));
  const changes = () =>
    $$('.rn-watched li').map((tile) => {
      const change = tile.querySelector('.rn-change');
      return change ? `${change.className.replace('rn-change ', '')}: ${textOf(change)}` : '';
    });
  const row = () => $('.rn-watched');
  /** Whether there is nothing of ours to see. */
  const unseen = () => $$('.rn-watched:not([hidden])').length === 0;
  const crosses = () => $$<HTMLButtonElement>('.rn-watched button');
  const focused = () => document.activeElement?.getAttribute('aria-label');
  const asked = (roblox: { to: (route: string) => { body: unknown }[] }) =>
    roblox.to(MANY).map((call) => (call.body as { items: { id: number }[] }).items.map(({ id }) => id));

  async function open(where = MARKET, now: Record<string, number | null> = {}, extra: Record<string, unknown> = {}) {
    page(where === HOME ? HOME_PAGE : MARKET_PAGE);
    const running = await run('priceWatch', where, { ...prices(now), ...extra });
    await pause(10);
    return running;
  }

  const FIVE = [watched(1, 300), watched(2, 100), watched(3, 500), watched(4, null), watched(5, 80)];
  const NOWADAYS = { 'Asset:1': 300, 'Asset:2': 250, 'Asset:3': null, 'Asset:4': 0, 'Asset:5': 30 };

  it('lists them all in the Marketplace, those that changed first', async () => {
    await save(...FIVE);
    const { roblox, errors } = await open(MARKET, NOWADAYS);
    expect(textOf($('h2', row()))).toBe('Watched prices');
    expect(names()).toEqual(['Item 2', 'Item 3', 'Item 4', 'Item 5', 'Item 1']);
    expect(numbers()).toEqual(['Robux 250', '', 'Free', 'Robux 30', 'Robux 300']);
    expect(changes()).toEqual([
      'rn-dearer: Robux 150',
      'rn-gone: Went off sale',
      'rn-back: Back on sale',
      'rn-cheaper: Robux 50',
      '',
    ]);
    expect($('.rn-change').title).toBe('Jan 2, 2026');
    expect(roblox.to(MANY)).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('lists only those that changed on Home', async () => {
    await save(...FIVE);
    await open(HOME, NOWADAYS);
    expect(row().hidden).toBe(false);
    expect(names()).toEqual(['Item 2', 'Item 3', 'Item 4', 'Item 5']);
  });

  it('is not put on Home while nothing has changed', async () => {
    await save(watched(1, 300));
    const { roblox } = await open(HOME, { 'Asset:1': 300 });
    expect($$('.rn')).toEqual([]);
    // Another tab starts over with the price of that day.
    await save(watched(1, 400));
    await vi.waitFor(() => expect(changes()).toEqual(['rn-cheaper: Robux 100']));
    expect(row().hidden).toBe(false);
    // And back again: what was shown goes out of sight.
    await save(watched(1, 300));
    await vi.waitFor(() => expect(row().hidden).toBe(true));
    expect(roblox.to(MANY)).toHaveLength(1);
  });

  it('shows that something is still off sale in the Marketplace', async () => {
    await save(watched(1, null));
    await open(MARKET, { 'Asset:1': null });
    expect(row().hidden).toBe(false);
    expect([numbers(), changes()]).toEqual([['Off sale'], ['']]);
  });

  it('links each to its page, with its picture, and keeps a hostile name as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await save(watched(1, 1, { name }), watched(2, 1, { type: 'Bundle' }));
    await open(MARKET, { 'Asset:1': 1, 'Bundle:2': 1 });
    await vi.waitFor(() => expect($$('.rn-watched img')).toHaveLength(2));
    const tiles = $$<HTMLAnchorElement>('.rn-watched .rn-tile');
    expect(tiles.map((tile) => [tile.getAttribute('href'), tile.title])).toEqual([
      ['/catalog/1/item', name],
      ['/bundles/2/item', 'Item 2'],
    ]);
    expect($$('.rn-watched img').map((img) => img.getAttribute('src'))).toEqual([
      'https://tr.rbxcdn.com/Asset/1',
      'https://tr.rbxcdn.com/BundleThumbnail/2',
    ]);
    expect(names()).toEqual([name, 'Item 2']);
  });

  it('says nothing about one that Roblox does not know any more', async () => {
    await save(watched(1, 5), watched(2, 5), watched(2, 5, { type: 'Bundle', name: 'The bundle' }));
    await open(MARKET, { 'Bundle:2': 5 });
    expect(names()).toEqual(['The bundle']);
    // It is still watched: maybe it comes back.
    expect(await stored()).toHaveLength(3);
  });

  it('stops watching the one whose cross is pressed, and goes when the last one is', async () => {
    await save(watched(1, 5), watched(1, 5, { type: 'Bundle', name: 'The bundle' }), watched(2, 5));
    await open(MARKET, { 'Asset:1': 5, 'Bundle:1': 5, 'Asset:2': 5 });
    byName('Stop watching The bundle').click();
    await vi.waitFor(() => expect(names()).toEqual(['Item 1', 'Item 2']));
    expect((await stored()).map((saved) => `${saved.type}:${saved.id}`)).toEqual(['Asset:1', 'Asset:2']);
    byName('Stop watching Item 1').click();
    byName('Stop watching Item 2').click();
    await vi.waitFor(() => expect(row().hidden).toBe(true));
    expect(await stored()).toEqual([]);
  });

  it('follows what another tab stops watching', async () => {
    await save(watched(1, 5), watched(2, 5));
    await open(MARKET, { 'Asset:1': 5, 'Asset:2': 5 });
    await save(watched(2, 5));
    expect(names()).toEqual(['Item 2']);
  });

  it.each([
    ['Marketplace', MARKET],
    ['Home', HOME],
  ])('asks nothing and adds nothing in the %s when nothing is watched', async (_, where) => {
    const { roblox, errors } = await open(where);
    expect(roblox.calls).toEqual([]);
    expect($$('.rn')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it.each([
    ['is busy', status(429)],
    ['fails', status(500)],
    ['refuses', status(403)],
    ['knows none of them', { data: [] }],
  ])('stays out of sight, without complaining, when Roblox %s', async (_, answer) => {
    await save(watched(1, 5));
    const { errors } = await open(MARKET, {}, { [MANY]: answer });
    expect(unseen()).toBe(true);
    expect($$('.rn')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it.each([
    ['Marketplace', MARKET],
    ['Home', HOME],
  ])('shows in the %s what another tab starts to watch, also when nothing was watched', async (_, where) => {
    const { roblox, errors } = await open(where, { 'Asset:1': 5, 'Asset:2': 5 });
    await save(watched(1, 9));
    await vi.waitFor(() => expect(names()).toEqual(['Item 1']));
    await save(watched(2, 9), watched(1, 9));
    await vi.waitFor(() => expect(names()).toEqual(['Item 2', 'Item 1']));
    // Only what is not known yet is asked about.
    expect(asked(roblox)).toEqual([[1], [2]]);
    expect($$('.rn-watched')).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('does not bring back what was taken off while an answer was on its way', async () => {
    page(MARKET_PAGE);
    await save(watched(1, 100), watched(2, 100));
    const running = await run('priceWatch', MARKET, prices({ 'Asset:1': 90, 'Asset:2': 90 }));
    await vi.waitFor(() => expect($$('.rn-watched .rn-tile')).toHaveLength(2));
    let late = (_: unknown) => {};
    running.roblox.routes[MANY] = () => new Promise((resolve) => (late = resolve));
    await save(watched(1, 100), watched(2, 100), watched(3, 100));
    await vi.waitFor(() => expect(running.roblox.to(MANY)).toHaveLength(2));
    await save(watched(1, 100), watched(3, 100));
    await vi.waitFor(() => expect($$('.rn-watched .rn-tile')).toHaveLength(1));
    late({ data: [costing(80, { id: 3, itemType: 'Asset' })] });
    await pause(10);
    expect($$('.rn-watched .rn-tile').map((tile) => tile.getAttribute('title'))).not.toContain('Item 2');
  });

  it('keeps what it has when another tab adds one that cannot be asked about', async () => {
    await save(watched(1, 5));
    const { roblox, errors } = await open(MARKET, { 'Asset:1': 5 });
    roblox.routes[MANY] = status(400);
    await save(watched(2, 5), watched(1, 5));
    await vi.waitFor(() => expect(roblox.to(MANY).length).toBeGreaterThan(1));
    await pause(10);
    expect(names()).toEqual(['Item 1']);
    expect(errors).toEqual([]);
  });

  it('draws nothing when it is turned off while it asks about what another tab added', async () => {
    const { roblox, errors } = await open(HOME);
    let late: (value: unknown) => void = () => undefined;
    roblox.routes[MANY] = () => new Promise((resolve) => (late = resolve));
    await save(watched(1, 9));
    await vi.waitFor(() => expect(roblox.to(MANY)).toHaveLength(1));
    await turnOff();
    late({ data: [costing(5, { id: 1 })] });
    await pause(10);
    expect($$('.rn')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('shows one row of six at first and more on demand, each with its own cross', async () => {
    const many = Array.from({ length: 10 }, (_, index) => index + 1);
    await save(...many.map((id) => watched(id, 5)));
    await open(MARKET, Object.fromEntries(many.map((id) => [`Asset:${id}`, 5])));
    expect(names()).toHaveLength(6);
    byName('Show more').click();
    expect(names()).toHaveLength(10);
    expect($$('.rn-watched-item > button')).toHaveLength(10);
    // The keyboard goes to the first new one, not to its cross.
    expect(document.activeElement).toBe($$('.rn-watched .rn-tile')[6]);
  });

  it('stays as long as somebody made it when one is taken off', async () => {
    const many = Array.from({ length: 30 }, (_, index) => index + 1);
    await save(...many.map((id) => watched(id, 5)));
    await open(MARKET, Object.fromEntries(many.map((id) => [`Asset:${id}`, 5])));
    byName('Show more').click();
    const cross = $$('.rn-watched-item > button')[9] as HTMLElement;
    cross.focus();
    cross.click();
    await vi.waitFor(() => expect($$('.rn-watched-item > button')[9]).toBe(document.activeElement));
    expect(names()).toHaveLength(12);
  });

  describe('a double click, or a key that is held down,', () => {
    const press = (element: Element, detail: number) => element.dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));

    it('stops watching only one', async () => {
      await save(watched(1, 5), watched(2, 5), watched(3, 5));
      await open(MARKET, { 'Asset:1': 5, 'Asset:2': 5, 'Asset:3': 5 });
      press(byName('Stop watching Item 1'), 1);
      await vi.waitFor(() => expect(names()).toEqual(['Item 2', 'Item 3']));
      // The second half of the click lands on the cross that moved there.
      const next = byName('Stop watching Item 2');
      press(next, 2);
      await pause();
      expect(names()).toEqual(['Item 2', 'Item 3']);
      expect(next.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true }))).toBe(false);
    });

    it('takes the news of only one as read', async () => {
      await save(watched(1, 500), watched(2, 500));
      await open(HOME, { 'Asset:1': 400, 'Asset:2': 400 });
      press(byName('Keep watching Item 1 from this price'), 1);
      await vi.waitFor(() => expect(names()).toEqual(['Item 2']));
      press(byName('Keep watching Item 2 from this price'), 2);
      await pause();
      expect(names()).toEqual(['Item 2']);
      expect((await stored()).map(({ price }) => price)).toEqual([400, 500]);
    });

    it('does not open the item once the check is gone from under the pointer', async () => {
      await save(watched(1, 500));
      await open(MARKET, { 'Asset:1': 400 });
      press(byName('Keep watching Item 1 from this price'), 1);
      await vi.waitFor(() => expect($$('.rn-watch-keep')).toEqual([]));
      const link = $('.rn-watched-item > a');
      // Roblox opens a link from further up in the page, and does not ask whether it was told not to.
      const opens = (detail: number) => {
        let reached = false;
        const roblox = (event: Event) => {
          reached = true;
          event.preventDefault();
        };
        document.body.addEventListener('click', roblox);
        const click = new MouseEvent('click', { detail, bubbles: true, cancelable: true });
        link.dispatchEvent(click);
        document.body.removeEventListener('click', roblox);
        return reached || !click.defaultPrevented;
      };
      // One press of its own and the Enter key open it as ever.
      expect([opens(2), opens(1), opens(0)]).toEqual([false, true, true]);
    });
  });

  it('shows six more than are open after one was taken off', async () => {
    const many = Array.from({ length: 40 }, (_, index) => index + 1);
    await save(...many.map((id) => watched(id, 5)));
    await open(MARKET, Object.fromEntries(many.map((id) => [`Asset:${id}`, 5])));
    byName('Show more').click();
    byName('Show more').click();
    expect(names()).toHaveLength(18);
    byName('Stop watching Item 1').click();
    await vi.waitFor(() => expect(names()[0]).toBe('Item 2'));
    byName('Show more').click();
    expect(names()).toHaveLength(24);
  });

  describe('for the keyboard, after a press on a cross', () => {
    const three = async () => {
      await save(watched(1, 5), watched(2, 5), watched(3, 5));
      await open(MARKET, { 'Asset:1': 5, 'Asset:2': 5, 'Asset:3': 5 });
    };
    const press = async (name: string) => {
      const cross = byName(`Stop watching ${name}`);
      cross.focus();
      cross.click();
      await vi.waitFor(() => expect(names()).not.toContain(name));
    };

    it('goes on at the cross that is in its place', async () => {
      await three();
      await press('Item 2');
      expect(focused()).toBe('Stop watching Item 3');
      await press('Item 3');
      expect(focused()).toBe('Stop watching Item 1');
    });

    it('goes on to what comes after the panel once the last one is gone', async () => {
      await save(watched(1, 5));
      await open(MARKET, { 'Asset:1': 5 });
      // A button that is switched off cannot take it.
      page('<button disabled>no</button><a href="/next" id="next">Next</a>');
      await press('Item 1');
      await vi.waitFor(() => expect(unseen()).toBe(true));
      expect(document.activeElement).toBe($('#next'));
    });

    it('goes on at the first after the first one', async () => {
      await three();
      await press('Item 1');
      expect(focused()).toBe('Stop watching Item 2');
    });

    it('stays on a link when the row is drawn anew', async () => {
      await three();
      $$<HTMLAnchorElement>('.rn-watched .rn-tile')[1]?.focus();
      await save(watched(1, 5), watched(2, 5), watched(3, 6));
      await vi.waitFor(() => expect(names()).toEqual(['Item 3', 'Item 1', 'Item 2']));
      expect(document.activeElement).toBe($$('.rn-watched .rn-tile')[1]);
    });

    it('is left where it is when it was not on a cross', async () => {
      await three();
      crosses()[0]?.blur();
      await save(watched(3, 5));
      await vi.waitFor(() => expect(names()).toEqual(['Item 3']));
      expect(document.activeElement).toBe(document.body);
    });
  });

  describe('the news about a price', () => {
    const toast = () => textOf(document.querySelector('.rn-toast'));
    const keeps = () => $$('.rn-watch-keep').map((button) => button.getAttribute('aria-label'));
    const keep = (name: string) => byName(`Keep watching ${name} from this price`);
    const two = async (where = MARKET) => {
      await save(watched(1, 300, { full: false }), watched(2, 100), watched(3, 7));
      await open(where, { 'Asset:1': 200, 'Asset:2': 250, 'Asset:3': 7 });
    };

    it('can be set aside for those that changed, and the next change is news again', async () => {
      await two();
      expect(keeps()).toEqual(['Keep watching Item 1 from this price', 'Keep watching Item 2 from this price']);
      keep('Item 1').click();
      await vi.waitFor(() => expect(keeps()).toEqual(['Keep watching Item 2 from this price']));
      const [first] = await stored();
      expect({ ...first, at: 0 }).toEqual({ id: 1, type: 'Asset', name: 'Item 1', price: 200, at: 0, full: true });
      expect((first?.at as number) - NOW).toBeLessThan(5000);
      expect(toast()).toContain('when the price of Item 1 changes.');
      byName('Undo').click();
      await vi.waitFor(async () => expect((await stored())[0]).toEqual(watched(1, 300, { full: false })));
      expect((await stored()).map((saved) => saved.id)).toEqual([1, 2, 3]);
    });

    it('empties the row on Home once all of it was read', async () => {
      await two(HOME);
      keep('Item 1').click();
      await vi.waitFor(() => expect(names()).toEqual(['Item 2']));
      keep('Item 2').click();
      await vi.waitFor(() => expect(row().hidden).toBe(true));
    });

    it('goes on for the keyboard at the next check, and never at a cross', async () => {
      await two();
      const press = async (name: string) => {
        keep(name).focus();
        keep(name).click();
        await vi.waitFor(() => expect(keeps()).not.toContain(`Keep watching ${name} from this price`));
      };
      // Item 1 goes back to where the unchanged ones are, and Item 2 takes its place.
      await press('Item 1');
      expect(focused()).toBe('Keep watching Item 2 from this price');
      await press('Item 2');
      expect(document.activeElement).toBe($$('.rn-watched .rn-tile')[0]);
    });

    it('can bring back what a cross took away, in its old place', async () => {
      await two();
      byName('Stop watching Item 2').click();
      await vi.waitFor(() => expect(names()).toEqual(['Item 1', 'Item 3']));
      expect(toast()).toBe('No longer watching Item 2Undo');
      byName('Undo').click();
      await vi.waitFor(() => expect(names()).toEqual(['Item 1', 'Item 2', 'Item 3']));
      expect(await stored()).toEqual([watched(1, 300, { full: false }), watched(2, 100), watched(3, 7)]);
    });

    it('brings back nothing that is watched again by then', async () => {
      await two();
      byName('Stop watching Item 2').click();
      await vi.waitFor(() => expect(names()).toHaveLength(2));
      await save(watched(2, 250), ...(await stored()));
      byName('Undo').click();
      await pause(10);
      expect((await stored()).map((saved) => [saved.id, saved.price])).toEqual([
        [2, 250],
        [1, 300],
        [3, 7],
      ]);
    });
  });

  it('stands below your friends on Home', async () => {
    await save(watched(1, 9));
    await open(HOME, { 'Asset:1': 5 });
    expect($('.friend-carousel-container').nextElementSibling).toBe($('.rn-home-panels'));
    expect($('.rn-home-panels > .rn-watched').style.order).toBe('2');
  });

  it('stands below the header of the Marketplace, above what was looked at last', async () => {
    await save(watched(1, 9));
    await saveElsewhere({ items: [{ id: 3, type: 'Asset', name: 'Seen', at: 1 }] });
    page(MARKET_PAGE);
    await run('priceWatch', MARKET, prices({ 'Asset:1': 5 }), {}, ['recentItems']);
    await vi.waitFor(() => expect($$('.rn-market-panels > section')).toHaveLength(2));
    expect($$('.rn-market-panels')).toHaveLength(1);
    expect($('.catalog-header').nextElementSibling).toBe($('.rn-market-panels'));
    expect([$('.rn-watched').style.order, $('.rn-recent-items').style.order]).toEqual(['1', '2']);
  });

  it('is removed when turned off', async () => {
    await save(watched(1, 9));
    await open(HOME, { 'Asset:1': 5 });
    await turnOff();
    expect($$('.rn')).toEqual([]);
    // A change that comes later draws nothing.
    await save(watched(1, 7));
    expect($$('.rn')).toEqual([]);
  });

  it.each([
    ['Marketplace', MARKET, MARKET_PAGE],
    ['Home', HOME, HOME_PAGE],
  ])('adds nothing to the %s when it is turned off while the prices are on their way', async (_, where, html) => {
    await save(watched(1, 9));
    page(html);
    let late: (value: unknown) => void = () => undefined;
    const { roblox, errors } = await run('priceWatch', where, {
      [MANY]: () => new Promise((resolve) => (late = resolve)),
    });
    await vi.waitFor(() => expect(roblox.to(MANY)).toHaveLength(1));
    expect($$('.rn')).toEqual([]);
    await turnOff();
    late({ data: [costing(5, { id: 1 })] });
    await pause(10);
    expect($$('.rn')).toEqual([]);
    expect(errors).toEqual([]);
  });
});
