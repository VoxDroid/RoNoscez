import { readFile } from 'node:fs/promises';
import { expect, shell, test } from './support.ts';

const ME = { user: 7 };
const ISO = '2025-01-02T03:04:05Z';

/** An editor that works like the one of Roblox: its own limits, its own list, and every press is saved. */
const EDITOR = `<script>
  const exports = {};
  // The way in which the scripts of Roblox hand their functions to each other.
  Object.defineProperty(exports, 'addAssetToAvatar', {
    enumerable: true,
    get: () => (added, worn, replace, unlimited) => {
      if (unlimited) return [added, ...worn];
      const most = added.assetType.id === 8 ? 3 : 1;
      let left = most - 1;
      return [added, ...worn.filter(({ assetType }) => assetType.id !== added.assetType.id || left-- > 0)];
    },
  });
  const set = (list) => {
    worn.currentlyWornAssetsList = list;
    hands.avatarCallLimiterItemCardsDisabled = true;
    draw();
    return fetch('https://avatar.roblox.com/v2/avatar/set-wearing-assets', {
      method: 'POST',
      body: JSON.stringify({ assets: list }),
    }).finally(() => { hands.avatarCallLimiterItemCardsDisabled = false; });
  };
  const worn = { currentlyWornAssetsList: WORN };
  const hands = {
    avatarCallLimiterItemCardsDisabled: false,
    setWearingAssets: set,
    wearAsset: (thing, unlimited) => set(exports.addAssetToAvatar(thing, worn.currentlyWornAssetsList, false, unlimited)),
    removeAsset: (thing) => { set(worn.currentlyWornAssetsList.filter(({ id }) => id !== thing.id)); },
  };
  // Parts of React inside of each other, down from the one at the top.
  const root = { stateNode: {} };
  const outer = { memoizedProps: { value: worn }, return: root };
  const inner = { memoizedProps: { value: hands }, return: outer };
  Object.assign(outer, { child: inner });
  root.stateNode.current = { child: outer };
  document.querySelector('.left-wrapper').__reactFiber$x = inner;
  const draw = () => {
    document.querySelector('#on').textContent = worn.currentlyWornAssetsList.map(({ id }) => id).join(' ');
    for (const card of document.querySelectorAll('.card'))
      card.classList.toggle('selected', worn.currentlyWornAssetsList.some(({ id }) => id === Number(card.textContent)));
  };
  for (const card of document.querySelectorAll('.card')) card.onclick = () => {
    const added = { id: Number(card.textContent), name: 'Hat ' + card.textContent, assetType: { id: 8 } };
    hands.wearAsset(added);
  };
  draw();
</script>`;

function editor(worn: object[], how: object = {}) {
  const cards = Array.from({ length: 12 }, (_, index) => `<button class="card">${100 + index}</button>`).join('');
  const state = { worn, saved: [] as { id: number; meta?: object }[][] };
  const html = shell(
    `<div class="left-wrapper" style="width:277px"><div class="section-content">Avatar</div></div><p id="on"></p>${cards}
    ${EDITOR.replace('WORN', JSON.stringify(worn))}`,
  );
  const routes = {
    'users /v1/users/authenticated': { id: 7 },
    'avatar /v2/avatar/avatar': () => ({ assets: state.worn }),
    'avatar /v2/avatar/set-wearing-assets': ({ body }: { body: unknown }) => {
      const { assets } = body as { assets: { id: number; meta?: object }[] };
      state.saved.push(assets);
      state.worn = assets.map(({ id, meta }) => ({ id, name: `Hat ${id}`, assetType: { id: id === 1 ? 11 : 8 }, meta }));
      return { success: true, invalidAssets: [], invalidAssetIds: [] };
    },
    ...how,
  };
  return { state, html, routes };
}

const asset = (id: number, type: number, meta?: object) => ({ id, name: `Hat ${id}`, assetType: { id: type }, meta });

test("Roblox's own editor keeps ten hats on, and the panel beside the avatar takes them off", async ({ visit, complaints }) => {
  const { state, html, routes } = editor([asset(1, 11), asset(2, 8, { version: 1 })]);
  const page = await visit('/my/avatar', html, routes);
  const panel = page.locator('.rn-wearing');
  await expect(panel).toContainText('1 of 10');
  for (let id = 100; id < 110; id++) await page.getByRole('button', { name: String(id), exact: true }).click();
  // The eleventh took the place of the one that was on for longest.
  await expect(page.locator('#on')).toHaveText('109 108 107 106 105 104 103 102 101 100 1');
  await expect(panel).toContainText('10 of 10');
  await expect(panel.getByRole('button', { name: 'Put Hat 2 back on' })).toBeDisabled();

  // What is pressed there goes through Roblox's editor, which saves it.
  await panel.getByRole('button', { name: 'Take off Hat 105' }).click();
  await expect(panel).toContainText('9 of 10');
  await expect(page.locator('#on')).toHaveText('109 108 107 106 104 103 102 101 100 1');
  await panel.getByRole('button', { name: 'Put Hat 2 back on' }).click();
  await expect(page.locator('#on')).toHaveText('2 109 108 107 106 104 103 102 101 100 1');
  await expect.poll(() => state.saved.at(-1)?.find(({ id }) => id === 2)?.meta).toEqual({ version: 1 });
  expect(
    state.saved
      .at(-1)
      ?.map(({ id }) => id)
      .sort((a, b) => a - b),
  ).toEqual([1, 2, 100, 101, 102, 103, 104, 106, 107, 108, 109]);

  // Back and forth, with the buttons and with the keyboard.
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#on')).toHaveText('109 108 107 106 104 103 102 101 100 1');
  await page.keyboard.press('Control+z');
  await expect(page.locator('#on')).toHaveText('105 109 108 107 106 104 103 102 101 100 1');
  await page.keyboard.press('Control+y');
  await expect(panel).toContainText('9 of 10');
  await expect(page.locator('#on')).toHaveText('109 108 107 106 104 103 102 101 100 1');
  expect(complaints).toEqual([]);
});

test('a page cannot save an avatar by pressing the buttons itself', async ({ visit }) => {
  const { state, html, routes } = editor([asset(2, 8)]);
  const page = await visit('/my/avatar', html, routes);
  await expect(page.locator('.rn-worn')).toHaveCount(1);
  await page.evaluate(() => {
    for (const button of document.querySelectorAll<HTMLButtonElement>('.rn-worn')) button.click();
  });
  await page.waitForTimeout(500);
  expect(state.saved).toEqual([]);
});

test("without the feature, Roblox's own limits stay", async ({ visit, store }) => {
  await store({ settings: { wearMore: { on: false } } });
  const { html, routes } = editor([asset(2, 8)]);
  const page = await visit('/my/avatar', html, routes);
  for (let id = 100; id < 104; id++) await page.getByRole('button', { name: String(id), exact: true }).click();
  await expect(page.locator('#on')).toHaveText('103 102 101');
  await expect(page.locator('.rn-wearing')).toHaveCount(0);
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
    shell('<div class="user-transactions-container"><div class="container-header">Roblox</div><p>Their own list</p></div>', ME),
    {
      'apis /transaction-records/v1/users/7/transaction-types': { HasPurchase: true, HasSale: true },
      'apis /transaction-records/v1/users/7/transactions': { data: [entry('=HYPERLINK("x")', -5), entry('Shoes', -10)] },
    },
  );
  const theirs = page.getByText('Their own list');
  await expect(theirs).toBeVisible();
  await page.getByRole('tab', { name: 'All transactions' }).click();
  await expect(theirs).toBeHidden();
  const view = page.getByRole('tabpanel', { name: 'All transactions' });
  await expect(view.getByText('2 of 2')).toBeVisible();

  // The arrow keys move between the tabs, and Roblox's part is back with the first one.
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeFocused();
  await expect(theirs).toBeVisible();
  await expect(view).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'All transactions' })).toBeFocused();
  await expect(theirs).toBeHidden();

  await view.getByRole('searchbox').fill('hyper');
  await expect(view.getByText('1 of 2')).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    view.getByRole('button', { name: 'Save as a table' }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^robux-purchase-.*\.csv$/);
  const text = await readFile(await file.path(), 'utf8');
  expect(text).toContain(`"'=HYPERLINK(""x"")",Item,Seller,,-5,`);
  expect(text).not.toContain('Shoes');
  expect(complaints).toEqual([]);
});

test('friends are listed, sorted and shown under the pointer, above the window', async ({ visit, complaints }) => {
  const people = ['Ann', 'Bob', 'Carl'].map((displayName, index) => ({
    id: index + 1,
    name: displayName.toLowerCase(),
    displayName,
  }));
  const page = await visit(
    '/users/friends',
    shell('<div id="friends-web-app"><h1 class="friends-title">Friends</h1>Roblox</div>', ME),
    {
      'friends /v1/users/7/friends/find': { PageItems: people.map(({ id }) => ({ id })) },
      'friends /v1/users/7/friends/online': { data: [{ id: 3 }] },
      'friends /v1/users/3/friends/count': { count: 12 },
      'friends /v1/users/3/followers/count': { count: 3400 },
      'friends /v1/users/3/followings/count': { count: 1 },
      'users /v1/users/3': { ...people[2], created: ISO },
      'users /v1/users': { data: people },
      'apis /profile-insights-api/v1/multiProfileInsights': { userInsights: [] },
    },
  );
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
  const own = page.getByRole('button', { name: 'Arrange menu' });
  // It looks like the entries above it.
  const [mine, theirs] = [await own.boundingBox(), await page.getByRole('link', { name: 'Trade' }).boundingBox()];
  expect(mine?.x).toBe(theirs?.x);
  expect(mine?.y).toBeGreaterThan(theirs?.y ?? 0);
  await own.click();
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
