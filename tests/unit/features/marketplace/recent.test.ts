import { beforeEach, describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { DETAILS, item, pause, saveElsewhere } from './fixtures.ts';

const ITEM = 'https://www.roblox.com/catalog/100/Fine-Hat';
const MARKET = 'https://www.roblox.com/catalog';
const MANY = 'catalog /v1/catalog/items/details';
const THUMBNAILS = 'thumbnails /v1/batch';
const ITEM_PAGE = '<div id="asset-resale-data-container"></div><div id="item-list-container-recommendations"></div>';
const MARKET_PAGE = '<div class="catalog-header"></div>';

type Entry = { id: number; type: 'Asset' | 'Bundle'; name: string; at: number };
const entry = (id: number, type: 'Asset' | 'Bundle' = 'Asset', name = `Item ${id}`): Entry => ({ id, type, name, at: id });

const routes = (extra: Record<string, unknown> = {}) => ({
  [DETAILS]: item(),
  [MANY]: (call: { body: unknown }) => ({
    data: (call.body as { items: { id: number; itemType: string }[] }).items.map((wanted) =>
      item({ ...wanted, lowestResalePrice: 0, itemRestrictions: [], price: wanted.id * 10 }),
    ),
  }),
  [THUMBNAILS]: (call: { body: unknown }) => ({
    data: (call.body as { requestId: string; type: string; targetId: number }[]).map(({ requestId, type, targetId }) => ({
      requestId,
      state: 'Completed',
      imageUrl: `https://tr.rbxcdn.com/${type}/${targetId}`,
    })),
  }),
  ...extra,
});

const save = (...items: unknown[]) => saveElsewhere({ items });
const stored = async () => ((await chrome.storage.local.get('items'))['items'] ?? []) as Entry[];
const names = () => $$('.rn-recent-items .rn-tile-name').map(textOf);
const prices = () => $$('.rn-recent-items .rn-tile-numbers').map(textOf);
const shown = () => vi.waitFor(() => expect($$('.rn-recent-items')).toHaveLength(1));
const priced = () => vi.waitFor(() => expect(prices().join('')).not.toBe(''));

async function market(extra: Record<string, unknown> = {}) {
  page(MARKET_PAGE);
  const running = await run('recentItems', MARKET, routes(extra));
  await shown();
  return running;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-10T12:00:00Z'));
});

describe('recently viewed', () => {
  it('saves the item that is being looked at', async () => {
    page(ITEM_PAGE);
    const { roblox, errors } = await run('recentItems', ITEM, routes());
    await vi.waitFor(async () => expect(await stored()).toHaveLength(1));
    const [saved] = await stored();
    expect(saved).toEqual({ id: 100, type: 'Asset', name: 'Fine Hat', at: expect.any(Number) });
    // The time of the visit; waiting moves the made-up clock on a little.
    expect((saved?.at as number) - Date.parse('2026-01-10T12:00:00Z')).toBeLessThan(1000);
    await pause(10);
    // It is not listed on its own page, and nothing else was looked at.
    expect($$('.rn-recent-items')).toHaveLength(0);
    expect(roblox.to(MANY)).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('shows the others under the recommendations, newest first', async () => {
    await save(entry(1), entry(100), entry(2, 'Bundle'));
    page(ITEM_PAGE);
    await run('recentItems', ITEM, routes());
    await shown();
    const root = $('.rn-recent-items');
    expect($('#item-list-container-recommendations').nextElementSibling).toBe(root);
    expect(textOf($('h2', root))).toBe('Recently viewed');
    expect(names()).toEqual(['Item 1', 'Item 2']);
    expect((await stored()).map((saved) => saved.id)).toEqual([100, 1, 2]);
  });

  it('tells an asset and a bundle with the same number apart', async () => {
    await save(entry(100, 'Bundle', 'The bundle'));
    page(ITEM_PAGE);
    await run('recentItems', ITEM, routes());
    await shown();
    expect(names()).toEqual(['The bundle']);
    expect((await stored()).map((saved) => `${saved.type}:${saved.id}`)).toEqual(['Asset:100', 'Bundle:100']);
  });

  it('shows the others also when the item cannot be saved', async () => {
    await save(entry(1));
    const write = chrome.storage.local.set.bind(chrome.storage.local);
    vi.spyOn(chrome.storage.local, 'set').mockImplementation((values) =>
      'items' in values ? Promise.reject(new Error('full')) : write(values),
    );
    page(ITEM_PAGE);
    const { errors } = await run('recentItems', ITEM, routes());
    await shown();
    expect(names()).toEqual(['Item 1']);
    expect(errors).toEqual([]);
  });

  it('keeps 24 and shows 12', async () => {
    await save(...Array.from({ length: 24 }, (_, index) => entry(index + 1)));
    page(ITEM_PAGE);
    await run('recentItems', ITEM, routes());
    await shown();
    const saved = await stored();
    expect(saved).toHaveLength(24);
    expect([saved[0]?.id, saved[1]?.id, saved[23]?.id]).toEqual([100, 1, 23]);
    expect(names()).toEqual(Array.from({ length: 12 }, (_, index) => `Item ${index + 1}`));
  });

  it('stands under the header of the Marketplace and saves nothing there', async () => {
    await save(entry(1));
    const { roblox } = await market();
    expect($('.catalog-header').nextElementSibling).toBe($('.rn-market-panels'));
    // Below the prices that are watched, which share that place.
    expect($('.rn-market-panels > .rn-recent-items').style.order).toBe('2');
    expect(await stored()).toEqual([entry(1)]);
    expect(roblox.to(DETAILS)).toEqual([]);
  });

  it('links each tile and asks for all pictures and prices at once', async () => {
    await save(entry(5), entry(6, 'Bundle'));
    const { roblox } = await market();
    await priced();
    await vi.waitFor(() => expect($$('.rn-recent-items img')).toHaveLength(2));
    const tiles = $$<HTMLAnchorElement>('.rn-recent-items .rn-tile');
    expect(tiles.map((tile) => [tile.getAttribute('href'), tile.title])).toEqual([
      ['/catalog/5/item', 'Item 5'],
      ['/bundles/6/item', 'Item 6'],
    ]);
    expect($$('.rn-recent-items img').map((img) => img.getAttribute('src'))).toEqual([
      'https://tr.rbxcdn.com/Asset/5',
      'https://tr.rbxcdn.com/BundleThumbnail/6',
    ]);
    expect(prices()).toEqual(['Robux 50', 'Robux 60']);
    expect(roblox.to(MANY).map((call) => call.body)).toEqual([
      {
        items: [
          { itemType: 'Asset', id: 5 },
          { itemType: 'Bundle', id: 6 },
        ],
      },
    ]);
  });

  it('tells free, off sale and unknown prices apart', async () => {
    await save(entry(1), entry(2), entry(3), entry(4));
    await market({
      [MANY]: {
        data: [
          item({ id: 1, price: 0, lowestResalePrice: 0, itemRestrictions: [] }),
          item({ id: 2, price: 75, lowestResalePrice: 0, itemRestrictions: [], isOffSale: true }),
          item({ id: 3, price: 75, lowestResalePrice: 1500, isOffSale: true }),
          { id: 4, name: 'broken' },
        ],
      },
    });
    await priced();
    expect(prices()).toEqual(['Free', 'Off sale', 'Robux 1,500', '']);
  });

  it('shows names and pictures before the prices arrive, and keeps them when prices fail', async () => {
    await save(entry(1));
    let late: (value: unknown) => void = () => undefined;
    await market({ [MANY]: () => new Promise((resolve) => (late = resolve)) });
    expect(names()).toEqual(['Item 1']);
    expect(prices()).toEqual(['']);
    late(status(500));
    await pause(10);
    expect(names()).toEqual(['Item 1']);
    expect(prices()).toEqual(['']);
  });

  it('puts the prices into the tiles that are there, and the focus stays', async () => {
    await save(entry(5), entry(6, 'Bundle'));
    let late: (value: unknown) => void = () => undefined;
    await market({ [MANY]: () => new Promise((resolve) => (late = resolve)) });
    const before = $$('.rn-recent-items .rn-tile');
    before[1]?.focus();
    late({
      data: [
        item({ id: 6, itemType: 'Bundle', price: 60, lowestResalePrice: 0, itemRestrictions: [] }),
        item({ id: 9, price: 1 }),
      ],
    });
    await priced();
    expect(prices()).toEqual(['', 'Robux 60']);
    expect($$('.rn-recent-items .rn-tile')).toEqual(before);
    expect(document.activeElement).toBe(before[1]);
  });

  it('shows nothing when nothing was looked at, or the list is damaged', async () => {
    await saveElsewhere({ items: 'nonsense' });
    page(MARKET_PAGE);
    const { roblox, errors } = await run('recentItems', MARKET, routes());
    await pause(10);
    expect($$('.rn-recent-items')).toHaveLength(0);
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('keeps the good entries of a list with a broken one', async () => {
    await save({ id: -1 }, entry(1), { id: 2, type: 'Place', name: 'x', at: 1 });
    await market();
    expect(names()).toEqual(['Item 1']);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await save(entry(1, 'Asset', name));
    await market({ [THUMBNAILS]: { data: [] } });
    expect(names()).toEqual([name]);
    expect($<HTMLAnchorElement>('.rn-recent-items .rn-tile').title).toBe(name);
    expect($$('.rn-recent-items img')).toHaveLength(0);
  });

  it('saves nothing when the item cannot be read, and still shows the others', async () => {
    await save(entry(1));
    page(ITEM_PAGE);
    const { errors } = await run('recentItems', ITEM, routes({ [DETAILS]: status(500) }));
    await vi.waitFor(() => expect($$('.rn-recent-items .rn-tile')).toHaveLength(1));
    expect(errors).toEqual([]);
    expect(await stored()).toEqual([entry(1)]);
  });

  it('forgets the list when asked to', async () => {
    await save(entry(1), entry(2));
    await market();
    expect(textOf(byName('Clear'))).toBe('Clear');
    byName('Clear').click();
    await vi.waitFor(async () => expect(await stored()).toEqual([]));
  });

  // recent.ts: the panel was added with `place`, so the watcher takes a removal for Roblox
  // drawing the page again and puts the panel straight back, old entries and all.
  it('takes the row away when the list is cleared', async () => {
    await save(entry(1), entry(2));
    await market();
    byName('Clear').click();
    await pause(10);
    expect($$('.rn-recent-items')).toHaveLength(0);
  });

  it('takes the keyboard on to what comes next when it is cleared with it', async () => {
    await save(entry(1));
    await market();
    page('<a href="/next" id="next">Next</a>');
    byName('Clear').focus();
    byName('Clear').click();
    expect(document.activeElement).toBe($('#next'));
  });

  it('is removed when turned off', async () => {
    await save(entry(1));
    await market();
    await saveElsewhere({ settings: { recentItems: { on: false } } });
    expect($$('.rn-recent-items')).toHaveLength(0);
    expect((await stored()).map((saved) => saved.id)).toEqual([1]);
  });

  it('adds no row when it is turned off before the page has a place for it', async () => {
    await save(entry(1));
    const { roblox } = await run('recentItems', MARKET, routes());
    await pause(10);
    await saveElsewhere({ settings: { recentItems: { on: false } } });
    page(MARKET_PAGE);
    await pause(10);
    expect($$('.rn-recent-items')).toHaveLength(0);
    expect(roblox.to(MANY)).toEqual([]);
  });
});
