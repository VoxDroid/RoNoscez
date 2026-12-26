import type { Locator } from '@playwright/test';
import { expect, shell, test } from './support.ts';

const DETAILS = {
  id: 100,
  itemType: 'Asset',
  name: 'Fine Hat',
  price: 1000,
  lowestResalePrice: 5000,
  collectibleItemId: 'abc',
  itemRestrictions: ['Collectible'],
};

/** The box of Roblox under an item: its chart, your copies and the resellers. */
const BOX = `<div id="asset-resale-data-container">
  <div id="price-chart" class="tab-pane">Price Chart of Roblox</div>
  <div id="item-details-limited-inventory-container" class="tab-pane active">Owned Items</div>
  <div id="resellers" class="tab-pane"><button type="button">Buy</button></div>
</div>`;

test('price history takes the place of the chart of Roblox only, and the resellers stay', async ({ visit, complaints }) => {
  const page = await visit('/catalog/100/Fine-Hat', shell(BOX), {
    'catalog /v1/catalog/items/100/details': DETAILS,
    'catalog /v1/assets/100/bundles': { data: [] },
    'apis /marketplace-sales/v1/item/abc/resale-data': {
      priceDataPoints: [{ value: 4000, date: new Date().toISOString() }],
      volumeDataPoints: [],
    },
  });
  await expect(page.locator('.rn-item-history')).toContainText('Average in this period');
  await expect(page.locator('#price-chart')).toBeHidden();
  await expect(page.locator('#item-details-limited-inventory-container')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buy' })).toBeVisible();
  // As far above the box as the parts of an item page are from each other.
  const below = (await page.locator('#asset-resale-data-container').boundingBox())?.y ?? 0;
  const ours = await page.locator('.rn-item-history').boundingBox();
  expect(below - ((ours?.y ?? 0) + (ours?.height ?? 0))).toBeCloseTo(24, 0);
  // In narrow windows Roblox has a tab for its chart, which still shows it.
  await page.setViewportSize({ width: 767, height: 900 });
  await page.locator('#price-chart').evaluate((chart) => chart.classList.add('active'));
  await expect(page.locator('#price-chart')).toBeVisible();
  // A wider window has no tabs, and Roblox leaves the mark on the chart.
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(page.locator('#price-chart')).toBeHidden();
  expect(complaints).toEqual([]);
});

test('recently viewed keeps its room from the edge in a narrow window without the other parts', async ({
  visit,
  store,
  complaints,
}) => {
  await store({
    settings: { itemFacts: { on: false }, friendsOwn: { on: false }, itemOwners: { on: false }, itemBundles: { on: false } },
    items: [{ id: 5, type: 'Asset', name: 'Old Hat', at: 1 }],
  });
  const page = await visit('/catalog/100/Fine-Hat', shell(`${BOX}<div id="item-list-container-recommendations"></div>`), {
    'catalog /v1/catalog/items/100/details': { ...DETAILS, itemRestrictions: [] },
  });
  await page.setViewportSize({ width: 600, height: 900 });
  const row = page.locator('.rn-recent-items');
  await expect(row).toBeVisible();
  expect((await row.boundingBox())?.x).toBeGreaterThanOrEqual(9);
  expect(complaints).toEqual([]);
});

/** What Roblox says about the lines that hold its prices. */
const CARD_STYLE = '<style>.text-overflow{overflow:hidden!important;white-space:nowrap;text-overflow:ellipsis}</style>';
const price = (amount: string, hidden = '') => `<span class="text-robux-tile" ${hidden}>${amount}</span>`;
const OWN_PRICE = { realMoney: { on: true, rate: 'PHP 699' } };

test('an amount on a card of Roblox goes below where there is no room, and stands once', async ({ visit, store, complaints }) => {
  await store({ settings: OWN_PRICE });
  const card = (inside: string) => `<div style="width:90px"><div class="item-card-price text-overflow">${inside}</div></div>`;
  const page = await visit(
    '/catalog',
    shell(`${CARD_STYLE}${card(price('40,000'))}${card(price('76', 'style="display: none;"') + price('76'))}`),
  );
  const lines = page.locator('.item-card-price');
  await expect(lines.first()).toContainText('PHP');
  // Nothing of the line is left out.
  expect(await lines.first().evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0);
  const top = async (selector: string) => (await lines.first().locator(selector).boundingBox())?.y ?? 0;
  expect(await top('.rn-worth')).toBeGreaterThan(await top('.text-robux-tile'));
  // Roblox writes this price twice and shows one, so there is one amount.
  await expect(lines.nth(1).locator('.rn-worth:visible')).toHaveCount(1);
  expect(complaints).toEqual([]);
});

test('next to a price of Roblox the money keeps its distance in a language that runs the other way', async ({
  visit,
  store,
  complaints,
}) => {
  await store({ settings: OWN_PRICE, language: 'ar' });
  const page = await visit('/catalog', shell(`<div class="item-card-price">${price('76')}</div>`));
  const worth = page.locator('.rn-worth');
  await expect(worth).toContainText('PHP');
  const [ours, theirs] = [await worth.boundingBox(), await page.locator('.text-robux-tile').boundingBox()];
  expect((ours?.x ?? 0) - ((theirs?.x ?? 0) + (theirs?.width ?? 0))).toBeGreaterThanOrEqual(3);
  expect(complaints).toEqual([]);
});

test('in a language that runs the other way, the chart still runs from old to new and names stay with their picture', async ({
  visit,
  store,
  complaints,
}) => {
  await store({ language: 'ar', items: [{ id: 5, type: 'Asset', name: 'Old Hat', at: 1 }] });
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString();
  const page = await visit('/catalog/100/Fine-Hat', shell(`${BOX}<div id="item-list-container-recommendations"></div>`), {
    'catalog /v1/catalog/items/100/details': DETAILS,
    'catalog /v1/assets/100/bundles': { data: [] },
    'apis /marketplace-sales/v1/item/abc/resale-data': {
      priceDataPoints: [
        { value: 4000, date: day(1) },
        { value: 3000, date: day(40) },
      ],
      volumeDataPoints: [],
    },
  });
  const dates = page.locator('.rn-chart-dates > *');
  await expect(dates.first()).toBeAttached();
  expect((await dates.first().boundingBox())?.x).toBeLessThan((await dates.last().boundingBox())?.x ?? 0);
  await expect(page.locator('.rn-recent-items .rn-tile-name')).toHaveCSS('text-align', 'right');
  expect(complaints).toEqual([]);
});

test('search fields are as high as what stands next to them', async ({ visit, complaints }) => {
  const page = await visit('/users/7/inventory', shell('<div id="inventory-container"><h1>Inventory</h1></div>', { user: 7 }));
  await expect(page.locator('.rn-inventory-bar .rn-search')).toHaveCSS('height', '32px');
  await expect(page.locator('.rn-inventory-bar select').first()).toHaveCSS('height', '32px');
  expect(complaints).toEqual([]);
});

test('the names of months stay whole in a narrow window, and lie over no row', async ({ visit, store, complaints }) => {
  await store({ settings: OWN_PRICE });
  const page = await visit(
    '/transactions',
    shell('<div class="user-transactions-container"><div class="container-header"></div></div>', { user: 7 }),
    {
      'apis /transaction-records/v1/users/7/transactions': {
        data: [
          {
            created: '2026-09-15T12:00:00Z',
            currency: { type: 'Robux', amount: -2_000_000 },
            details: { id: 1, name: 'Fine Hat', type: 'Asset' },
          },
        ],
      },
    },
  );
  await page.setViewportSize({ width: 300, height: 700 });
  await page.getByRole('tab', { name: 'All transactions' }).click();
  const head = page.locator('.rn-month > header');
  await expect(head).toContainText('PHP');
  await expect(head).toHaveCSS('position', 'static');
  expect(await head.locator('h3').evaluate((title) => title.getClientRects()[0]?.height)).toBeLessThan(30);
  // The money below ends where the sum above it ends.
  const end = async (selector: string) => {
    const box = await head.locator(selector).boundingBox();
    return (box?.x ?? 0) + (box?.width ?? 0);
  };
  expect(Math.abs((await end('.rn-worth')) - (await end('.rn-amount')))).toBeLessThan(2);
  expect(complaints).toEqual([]);
});

const HIDDEN = { streamerMode: { on: true } };
const covered = (of: Locator) => expect(of).toHaveCSS('filter', 'blur(9px)');
const readable = (of: Locator) => expect(of).toHaveCSS('filter', 'none');

test('streamer mode covers what was spent, also below the search and above the years, and not the start', async ({
  visit,
  store,
  complaints,
}) => {
  await store({ settings: HIDDEN });
  const spent = {
    created: '2025-05-01T12:00:00Z',
    currency: { type: 'Robux', amount: -250 },
    details: { id: 1, name: 'Fine Hat', type: 'Asset' },
  };
  const page = await visit(
    '/transactions',
    shell(
      `<div class="user-transactions-container"><div class="container-header"></div>
       <div class="balance-label icon-robux-container"><span>1,234</span><a href="/upgrade">Buy Robux</a></div></div>`,
      { user: 7 },
    ),
    { 'apis /transaction-records/v1/users/7/transactions': { data: [spent] } },
  );
  await covered(page.locator('.balance-label > span'));
  await readable(page.locator('.balance-label > a'));
  await page.getByRole('tab', { name: 'Lifetime spending' }).click();
  await readable(page.locator('.rn-spending'));
  await readable(page.getByRole('button', { name: 'Add it all up' }));
  await page.getByRole('button', { name: 'Add it all up' }).click();
  await expect(page.locator('.rn-sum-total')).toBeVisible();
  // Away from the button that was pressed, which took the keyboard along.
  await page.mouse.click(1, 1);
  await covered(page.locator('.rn-spending'));
  // Whoever points at the search reads the words around it, and no amount.
  await page.getByRole('searchbox').hover();
  await readable(page.locator('.rn-spending'));
  await covered(page.locator('.rn-spending .rn-note.rn-private'));
  await covered(page.locator('.rn-year > small').first());
  await page.getByRole('button', { name: /2025/ }).hover();
  await readable(page.locator('.rn-year > small').first());
  expect(complaints).toEqual([]);
});

test('streamer mode leaves readable what holds nothing private', async ({ visit, store, complaints }) => {
  await store({ settings: HIDDEN });
  const tile = (inside: string) => `<div class="friends-carousel-tile">${inside}</div>`;
  const label = (words: string) => `<div data-testid="friends-carousel-tile-labels">${words}</div>`;
  const page = await visit(
    '/home',
    shell(
      `<div id="HomeContainer">${tile(`<div class="add-friends-icon-container">+</div>${label('Add Friends')}`)}
       ${tile(`<div class="avatar"></div>${label('Somebody')}`)}</div>
       <div class="rn-badges"><button type="button" class="rn-compare">Compare with a friend</button></div>`,
      { user: 7 },
    ),
  );
  const labels = page.locator('[data-testid="friends-carousel-tile-labels"]');
  await readable(labels.first());
  await covered(labels.last());
  await readable(page.locator('.rn-compare'));
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('option', { name: /Profile|Friends|Inventory/ });
  await expect(palette.first()).toBeVisible();
  for (const own of await palette.all()) await readable(own);
  expect(complaints).toEqual([]);
});

test('the check on a watched tile stands next to the cross, and the message with Undo can be pressed', async ({
  visit,
  store,
  complaints,
}) => {
  await store({ watched: [{ id: 5, type: 'Asset', name: 'Old Hat', price: 500, at: 1, full: true }] });
  const page = await visit('/catalog', shell('<div class="catalog-header"></div>'), {
    'catalog /v1/catalog/items/details': { data: [{ id: 5, itemType: 'Asset', name: 'Old Hat', price: 100 }] },
  });
  await page.locator('.rn-watched-item').hover();
  const keep = page.getByRole('button', { name: 'Keep watching Old Hat from this price' });
  const [check, cross] = [
    await keep.boundingBox(),
    await page.getByRole('button', { name: 'Stop watching Old Hat' }).boundingBox(),
  ];
  expect((check?.x ?? 0) + (check?.width ?? 0)).toBeLessThanOrEqual(cross?.x ?? 0);
  await keep.click();
  await expect(page.locator('.rn-watched-item .rn-change')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.rn-watched-item .rn-change')).toBeVisible();
  expect(complaints).toEqual([]);
});

test('a message in a small window lies over nothing that is in it', async ({ visit, store, complaints }) => {
  await store({ settings: { pendingCommunities: { on: false } } });
  const link = '<a class="groups-list-item" href="/communities/1/x"><div class="group-list-item-info"><span>One</span></div></a>';
  const page = await visit(
    '/communities',
    shell(`<div class="groups-list-search"></div><div class="groups-list-items-container"><div>${link}</div></div>`, { user: 7 }),
    {
      'groups /v1/users/7/groups/roles': {
        data: [{ group: { id: 1, name: 'One', memberCount: 5 }, role: { name: 'Fan', rank: 1 } }],
      },
    },
  );
  await page.getByRole('button', { name: 'Folders' }).click();
  const name = page.getByRole('textbox', { name: 'Name of a new folder' });
  await name.fill('Games');
  await name.press('Enter');
  await page.getByRole('button', { name: 'Remove the folder Games' }).click();
  const note = page.locator('.rn-toast');
  await expect(note).toBeVisible();
  // Once it has risen to its place.
  await page.waitForTimeout(400);
  const [message, field] = [await note.boundingBox(), await name.boundingBox()];
  expect(message?.y ?? 0).toBeGreaterThanOrEqual((field?.y ?? 0) + (field?.height ?? 0));
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Remove the folder Games' })).toBeVisible();
  expect(complaints).toEqual([]);
});

test('a card of a store that is higher for its money leaves no hole in the next row', async ({ visit, store, complaints }) => {
  await store({ settings: OWN_PRICE });
  // As Roblox has them: they float, and are as high as what is in them.
  const card = (amount: string) =>
    `<li style="float:left;width:160px"><div class="store-card-price"><span class="text-robux" style="display:inline-block">${amount}</span></div></li>`;
  const page = await visit(
    '/games/1/Name',
    shell(`<ul class="hlist store-cards" style="width:480px;margin:0;padding:0;list-style:none">
      ${card('123,456,789,012')}${card('1')}${card('2')}${card('3')}</ul>`),
  );
  const cards = page.locator('.store-cards > li');
  await expect(page.locator('.rn-worth')).toHaveCount(4);
  const height = async (at: number) => (await cards.nth(at).locator('.store-card-price').boundingBox())?.height ?? 0;
  expect(await height(0)).toBeGreaterThan(await height(1));
  expect((await cards.nth(3).boundingBox())?.x).toBeCloseTo((await cards.nth(0).boundingBox())?.x ?? -1, 0);
  expect(complaints).toEqual([]);
});
