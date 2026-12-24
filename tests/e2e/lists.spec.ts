import { readFile } from 'node:fs/promises';
import { expect, shell, test } from './support.ts';

const ME = { user: 7 };
const ISO = '2025-01-02T03:04:05Z';

test('ten accessories are saved with one press, and everything else stays on', async ({ visit, complaints }) => {
  const asset = (id: number, type: number, meta?: object) => ({ id, name: `Worn ${id}`, assetType: { id: type }, meta });
  const how = { order: 13, puffiness: 1, version: 1 };
  let worn = [asset(1, 11), asset(2, 8), asset(3, 41, how)];
  const saved: unknown[] = [];
  let visits = 0;
  // The rebuilt pages of Roblox do not say who is signed in, so neither does this one.
  const editor = shell('<div class="left-wrapper"><div class="section-content"><p>Avatar</p></div></div>');
  const page = await visit('/my/avatar', editor, {
    'users /v1/users/authenticated': { id: 7 },
    'avatar /v2/avatar/avatar': () => ({ assets: worn }),
    'avatar /v1/avatar-inventory': {
      avatarInventoryItems: Array.from({ length: 12 }, (_, index) => ({ itemId: 100 + index, itemName: `Hat ${index}` })),
    },
    'avatar /v2/avatar/set-wearing-assets': ({ body }: { body: unknown }) => {
      const { assets } = body as { assets: { id: number; meta?: object }[] };
      saved.push(assets);
      worn = assets.map(({ id, meta }) => asset(id, id === 1 ? 11 : 8, meta));
      return { success: true, invalidAssets: [], invalidAssetIds: [] };
    },
  });
  page.on('load', () => visits++);
  await page.getByRole('button', { name: 'Wear up to 10 accessories' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('You wear 2 of 10.')).toBeVisible();
  for (let index = 0; index < 8; index++) await dialog.getByRole('button', { name: `Hat ${index}`, exact: true }).click();
  await expect(dialog.getByText('You wear 10 of 10.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Hat 8', exact: true })).toBeDisabled();
  expect(saved).toHaveLength(0);

  await dialog.getByRole('button', { name: 'Save to my avatar' }).click();
  await expect.poll(() => visits).toBe(1);
  const hats = Array.from({ length: 8 }, (_, index) => ({ id: 100 + index }));
  expect(saved).toEqual([[{ id: 1 }, { id: 2 }, { id: 3, meta: how }, ...hats]]);
  await page.getByRole('button', { name: 'Wear up to 10 accessories' }).click();
  await expect(page.getByRole('dialog').getByText('You wear 10 of 10.')).toBeVisible();
  expect(complaints).toEqual([]);
});

test('a script in the page cannot save an avatar', async ({ visit }) => {
  let saves = 0;
  const page = await visit('/my/avatar', shell('<div class="left-wrapper"><div class="section-content"></div></div>', ME), {
    'users /v1/users/authenticated': { id: 7 },
    'avatar /v2/avatar/avatar': { assets: [{ id: 2, name: 'Hat', assetType: { id: 8 } }] },
    'avatar /v1/avatar-inventory': { avatarInventoryItems: [] },
    'avatar /v2/avatar/set-wearing-assets': () => {
      saves++;
      return { success: true };
    },
  });
  await page.getByRole('button', { name: 'Wear up to 10 accessories' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Take off Hat' }).click();
  await expect(dialog.getByRole('button', { name: 'Save to my avatar' })).toBeEnabled();
  await page.evaluate(() => {
    for (const button of document.querySelectorAll<HTMLButtonElement>('dialog .rn-primary')) button.click();
  });
  await page.waitForTimeout(500);
  expect(saves).toBe(0);
  await expect(dialog).toBeVisible();
});

test('transactions are found and saved as a table that runs no formulas', async ({ visit, complaints }) => {
  const entry = (name: string, amount: number) => ({
    created: ISO,
    agent: { name: 'Seller' },
    details: { name, type: 'Asset' },
    currency: { amount },
  });
  const page = await visit(
    '/transactions',
    shell('<div class="user-transactions-container"><div class="container-header">Roblox</div></div>', ME),
    {
      'apis /transaction-records/v1/users/7/transaction-types': { HasPurchase: true, HasSale: true },
      'apis /transaction-records/v1/users/7/transactions': { data: [entry('=HYPERLINK("x")', -5), entry('Shoes', -10)] },
    },
  );
  await page.getByRole('button', { name: 'All transactions' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('2 of 2')).toBeVisible();
  await dialog.getByRole('searchbox').fill('hyper');
  await expect(dialog.getByText('1 of 2')).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Save as a table' }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^robux-purchase-.*\.csv$/);
  const text = await readFile(await file.path(), 'utf8');
  expect(text).toContain(`"'=HYPERLINK(""x"")",Asset,Seller,,-5,`);
  expect(text).not.toContain('Shoes');
  expect(complaints).toEqual([]);
});

test('friends are listed, sorted and shown under the pointer, above the window', async ({ visit, complaints }) => {
  const people = ['Ann', 'Bob', 'Carl'].map((displayName, index) => ({
    id: index + 1,
    name: displayName.toLowerCase(),
    displayName,
  }));
  const page = await visit('/users/friends', shell('<div id="friends-web-app">Roblox</div>', ME), {
    'friends /v1/users/7/friends/find': { PageItems: people.map(({ id }) => ({ id })) },
    'friends /v1/users/7/friends/online': { data: [{ id: 3 }] },
    'friends /v1/users/3/friends/count': { count: 12 },
    'friends /v1/users/3/followers/count': { count: 3400 },
    'friends /v1/users/3/followings/count': { count: 1 },
    'users /v1/users/3': { ...people[2], created: ISO },
    'users /v1/users': { data: people },
    'apis /profile-insights-api/v1/multiProfileInsights': { userInsights: [] },
  });
  await page.getByRole('button', { name: 'All friends' }).click();
  const dialog = page.getByRole('dialog');
  const names = dialog.locator('.rn-person a');
  await expect(names).toHaveText(['Carl', 'Ann', 'Bob']);
  await dialog.getByLabel('Sort').focus();
  await page.keyboard.press('b');
  await expect(names).toHaveText(['Ann', 'Bob', 'Carl']);
  await names.last().hover();
  const peek = page.getByRole('tooltip');
  await expect(peek).toContainText('3.4K');
  // Really on top, and inside of the window.
  const box = (await peek.boundingBox()) as { x: number; y: number; width: number; height: number };
  expect(box.y + box.height).toBeLessThanOrEqual(900);
  await page.keyboard.press('Escape');
  await expect(peek).toBeHidden();
  expect(complaints).toEqual([]);
});

test('an entry of the menu can be hidden, and stays hidden', async ({ visit, complaints }) => {
  const entry = (name: string) => `<li><a href="/${name.toLowerCase()}"><span class="text-truncate-end">${name}</span></a></li>`;
  const html = shell(`<div class="left-nav"><nav><ul>${['Home', 'Messages', 'Trade'].map(entry).join('')}</ul></nav></div>`, ME);
  const page = await visit('/home', html);
  await page.getByRole('button', { name: 'Arrange menu' }).click();
  await page
    .getByRole('dialog')
    .getByRole('switch', { name: /Messages/ })
    .click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Messages' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Trade' })).toBeVisible();
  const next = await visit('/home', html);
  await expect(next.getByRole('link', { name: 'Trade' })).toBeVisible();
  await expect(next.getByRole('link', { name: 'Messages' })).toBeHidden();
  expect(complaints).toEqual([]);
});

test('all trades say what was in them, and are found by an item', async ({ visit, complaints }) => {
  const item = (itemName: string, recentAveragePrice: number) => ({
    itemName,
    itemTarget: { itemType: 'Asset', targetId: '5' },
    recentAveragePrice,
  });
  const trade = (id: number, displayName: string) => ({
    id,
    user: { id: id + 10, name: displayName.toLowerCase(), displayName },
    created: ISO,
    status: 'Completed',
  });
  const offers = (mine: object, theirs: object) => ({
    participantAOffer: { user: { id: 7 }, robux: 0, items: [mine] },
    participantBOffer: { user: { id: 9 }, robux: 0, items: [theirs] },
  });
  const page = await visit(
    '/trades',
    shell('<div class="trade-row-list"><div class="trades-header"><h1>Trades</h1></div></div>', ME),
    {
      'trades /v1/trades/Completed': { data: [trade(1, 'Ann'), trade(2, 'Bob')], nextPageCursor: null },
      'trades /v2/trades/1': offers(item('Red Hat', 100), item('Crown', 150)),
      'trades /v2/trades/2': offers(item('Sword', 90), item('Shoes', 40)),
    },
  );
  await page.getByRole('button', { name: 'All trades' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('You get 50 more')).toBeVisible();
  await expect(dialog.getByText('You get 50 less')).toBeVisible();
  await dialog.getByRole('searchbox').fill('crown');
  await expect(dialog.getByText('1 of 2')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Bob' })).toHaveCount(0);
  expect(complaints).toEqual([]);
});

test('Home shows what friends play, and the numbers in the menu can be hidden', async ({ visit, store, complaints }) => {
  await store({ settings: { declutter: { on: true, download: false, robux: false, counts: true } } });
  const playing = (id: number, lastLocation: string, rootPlaceId: number) => ({
    id,
    userPresence: { lastLocation, rootPlaceId },
  });
  const page = await visit(
    '/home',
    shell(
      `<div class="left-nav"><nav><ul><li><a href="/x">Friends <b class="foundation-web-status-indicator">231</b></a></li></ul></nav></div>
       <div id="HomeContainer"><div class="friend-carousel-container"><h2>Friends</h2></div></div>`,
      ME,
    ),
    {
      'friends /v1/users/7/friends/online': { data: [playing(1, 'Tower', 10), playing(2, 'Kite', 20), playing(3, 'Kite', 20)] },
      'users /v1/users': { data: [1, 2, 3].map((id) => ({ id, name: `u${id}`, displayName: `User ${id}` })) },
      'apis /universes/v1/places/': { universeId: 1 },
    },
  );
  const row = page.getByRole('region', { name: 'Friends are playing' });
  await expect(row.locator('.rn-tile-name')).toHaveText(['Kite', 'Tower']);
  await expect(row.getByText('2 friends')).toBeVisible();
  await expect(row.getByText('User 1')).toBeVisible();
  await expect(page.getByText('231')).toBeHidden();
  expect(complaints).toEqual([]);
});
