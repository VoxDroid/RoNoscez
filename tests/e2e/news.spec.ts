import { expect, shell, test } from './support.ts';

const ME = { user: 7 };
const AGO = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const IN = (hours: number) => AGO(-hours);

const experience = (id: number, name: string, more: object = {}) => ({
  id,
  rootPlaceId: id / 10,
  name,
  creator: { id: 1, name: 'Builder', type: 'User' },
  playing: 500,
  visits: 5000,
  maxPlayers: 20,
  created: '2020-01-02T03:04:05Z',
  updated: AGO(5),
  ...more,
});

const tile = (id: number, name: string) =>
  `<div><div class="friends-carousel-tile"><a class="avatar-card-link" href="/users/${id}/profile">o</a>
   <a href="/users/${id}/profile" data-testid="friends-carousel-tile-labels"><span>${name}</span></a></div></div>`;
const HOME = `<div id="HomeContainer"><div class="section"><h1>Home</h1></div>
  <div class="friend-carousel-container"><div class="friends-carousel-list-container" style="display:flex;width:480px">
  ${tile(9, 'Ann')}${tile(8, 'Bob')}${tile(6, 'Cal')}${tile(5, 'Dee')}</div></div></div>`;
const HOME_ANSWERS = {
  'apis /search-landing-page-api/v1': {
    sorts: [{ sortId: 'RecentlyVisited', games: [{ universeId: 200, rootPlaceId: 20, name: 'Tower' }] }],
  },
  'games /v1/games/votes': { data: [] },
  'games /v1/games': ({ url }: { url: URL }) => ({
    data: [experience(200, 'Tower'), experience(300, 'Farm', { updated: AGO(900) })].filter((entry) =>
      url.searchParams.get('universeIds')?.split(',').includes(String(entry.id)),
    ),
  }),
  'friends /v1/users/7/friends/find': { PageItems: [{ id: 9 }, { id: 8 }, { id: 6 }, { id: 5 }, { id: 4 }], NextCursor: null },
  'friends /v1/users/7/friends/online': { data: [] },
  'users /v1/users': { data: [{ id: 4, name: 'eve', displayName: 'Eve' }] },
};

test('favorite friends come first on Home, also those that Roblox leaves out, and a label says who is who', async ({
  visit,
  store,
  complaints,
}) => {
  await store({ circles: { 7: { favorites: [6, 4], labels: [{ name: 'School', ids: [8], closed: false }] } } });
  const page = await visit('/home', shell(HOME, ME), HOME_ANSWERS);
  await expect(page.getByRole('link', { name: 'Eve' })).toBeVisible();
  await expect(page.locator('.friends-carousel-tile', { hasText: 'Bob' })).toContainText('School');
  const left = async (name: string) => (await page.getByText(name, { exact: true }).boundingBox())?.x ?? Number.NaN;
  expect(await left('Cal')).toBeLessThan(await left('Ann'));
  expect(await left('Eve')).toBeLessThan(await left('Ann'));
  // One of the others made room.
  await expect(page.getByText('Dee', { exact: true })).toBeHidden();
  expect(complaints).toEqual([]);
});

test('a friend who starts to play is told to the page of Roblox, which draws its own cards', async ({ visit, complaints }) => {
  let plays = false;
  const card = `<div class="friends-carousel-tile"><a href="/users/9/profile">Ann</a><div class="avatar-status"></div></div>`;
  const page = await visit('/home', shell(`<div id="HomeContainer">${card}</div>`, ME), {
    ...HOME_ANSWERS,
    'presence /v1/presence/users': () => ({
      userPresences: [
        {
          userId: 9,
          userPresenceType: plays ? 2 : 0,
          lastLocation: plays ? 'Tower' : 'Website',
          placeId: plays ? 20 : null,
          rootPlaceId: plays ? 20 : null,
          gameId: plays ? 'server' : null,
          universeId: plays ? 200 : null,
        },
      ],
    }),
  });
  await expect(page.locator('.friends-carousel-tile')).toBeVisible();
  // What Roblox's own script does with it.
  await page.evaluate(() =>
    document.addEventListener('Roblox.Presence.Update', (event) => {
      const [ann] = (event as CustomEvent<{ userId: number; lastLocation: string }[]>).detail;
      (document.querySelector('.avatar-status') as Element).textContent = `${ann?.userId} ${ann?.lastLocation}`;
    }),
  );
  plays = true;
  const back = async () => {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    return page.locator('.avatar-status').textContent();
  };
  await expect.poll(back, { timeout: 25_000, intervals: [1000] }).toBe('9 Tower');
  expect(complaints).toEqual([]);
});

test('Home shows what was updated, and no longer after a visit', async ({ visit, stored, complaints }) => {
  const page = await visit('/home', shell(HOME, ME), HOME_ANSWERS);
  await expect(page.getByRole('region', { name: 'New updates' })).toContainText('Tower');
  await visit(
    '/games/20/Tower',
    shell('<div id="game-detail-meta-data" data-universe-id="200" data-place-id="20" data-root-place-id="20"></div>', ME),
    HOME_ANSWERS,
  );
  await expect.poll(async () => Object.keys(((await stored('visits')) as object) ?? {})).toEqual(['200']);
  const again = await visit('/home', shell(HOME, ME), HOME_ANSWERS);
  await expect(again.locator('.friends-carousel-tile').first()).toBeVisible();
  await again.waitForTimeout(800);
  await expect(again.getByRole('region', { name: 'New updates' })).toHaveCount(0);
  expect(complaints).toEqual([]);
});

test('pinned experiences go into folders, with the keyboard alone', async ({ visit, store, stored, complaints }) => {
  await store({
    pins: [
      { universeId: 200, placeId: 20, name: 'Tower' },
      { universeId: 300, placeId: 30, name: 'Farm' },
    ],
  });
  const page = await visit('/home', shell(HOME, ME), HOME_ANSWERS);
  const pinned = page.getByRole('region', { name: 'Pinned' });
  await pinned.getByRole('button', { name: 'Folders' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Folders' });
  await dialog.getByRole('textbox', { name: 'Name of a new folder' }).fill('Obbies');
  await page.keyboard.press('Enter');
  await dialog.getByRole('combobox', { name: 'Folder of Tower' }).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await pinned.getByRole('button', { name: 'Obbies' }).press('Enter');
  await expect(pinned.getByRole('link', { name: 'Tower' })).toBeVisible();
  await expect(pinned.getByRole('link', { name: 'Farm' })).toHaveCount(0);
  await expect(pinned.getByRole('button', { name: 'Obbies' })).toBeFocused();
  await expect.poll(() => stored('shelves')).toEqual([{ name: 'Obbies', ids: [200], closed: false }]);
  expect(complaints).toEqual([]);
});

const ITEM = `<div class="price-row-container"><div class="price-container-text"><span class="text-robux-lg">250</span></div></div>
  <div id="asset-resale-data-container"></div>`;
const hat = (price: number | null, more: object = {}) => ({ id: 100, itemType: 'Asset', name: 'Fine Hat', price, ...more });

test('a price is watched on the page of an item, and Home says when it fell', async ({ visit, stored, complaints }) => {
  const page = await visit('/catalog/100/Fine-Hat', shell(ITEM, ME), {
    'catalog /v1/catalog/items/100/details': hat(250),
    'catalog /v1/assets/100/bundles': { data: [] },
    'economy /v2/assets/100/details': { Updated: AGO(9) },
  });
  await page.getByRole('button', { name: 'Watch the price' }).click();
  await expect(page.getByRole('button', { name: 'Watching the price', pressed: true })).toBeVisible();
  await expect.poll(async () => ((await stored('watched')) as { price: number }[])?.[0]?.price).toBe(250);
  const details = (price: number) => ({ ...HOME_ANSWERS, 'catalog /v1/catalog/items/details': { data: [hat(price)] } });
  const same = await visit('/home', shell(HOME, ME), details(250));
  await same.waitForTimeout(800);
  await expect(same.getByText('Watched prices')).toBeHidden();
  const cheaper = await visit('/home', shell(HOME, ME), details(180));
  const row = cheaper.getByRole('region', { name: 'Watched prices' });
  await expect(row.getByRole('link', { name: 'Fine Hat' })).toContainText('180');
  await expect(row.locator('.rn-cheaper')).toContainText('70');
  await row.getByRole('listitem').hover();
  await row.getByRole('button', { name: 'Stop watching Fine Hat' }).click();
  await expect(cheaper.getByText('Watched prices')).toBeHidden();
  expect(complaints).toEqual([]);
});

test('prices are in money once somebody says what Robux cost', async ({ visit, settings, complaints }) => {
  await settings.getByRole('link', { name: 'Marketplace' }).click();
  await settings.getByRole('switch', { name: 'Real money' }).press('Enter');
  const rate = settings.getByRole('textbox', { name: 'Your own price for 1,000 Robux' });
  await rate.fill('€10');
  await rate.press('Tab');
  const page = await visit('/catalog/100/Fine-Hat', shell(ITEM, ME), {
    'catalog /v1/catalog/items/100/details': hat(250),
    'catalog /v1/assets/100/bundles': { data: [] },
  });
  await expect(page.locator('.price-container-text')).toContainText('≈ €2.50');
  expect(complaints).toEqual([]);
});

test('the window for buying says what is left', async ({ visit, complaints }) => {
  const page = await visit('/catalog/100/Fine-Hat', shell(ITEM, ME), {
    'catalog /v1/catalog/items/100/details': hat(250),
    'catalog /v1/assets/100/bundles': { data: [] },
  });
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      `<div role="dialog"><div id="rbx-unified-purchase-heading">Buy Item</div><div><div class="unified-modal-thumbnail-container"></div>
       <div><b>Fine Hat</b><span style="text-decoration: line-through;"><i class="icon-regular-robux"></i><span>250</span></span>
       <span><i class="icon-regular-robux"></i><span>1,200</span></span></div></div></div>`,
    );
  });
  await expect(page.locator('.rn-balance-after')).toHaveText('Left after this: Robux 34');
  expect(complaints).toEqual([]);
});

const GAME = `<div id="game-detail-meta-data" data-universe-id="200" data-place-id="20" data-root-place-id="20" data-place-name="Tower"></div>
  <div class="game-about-tab-container"><div class="virtual-event-game-details-container"><div class="container-header"><h3>Events</h3></div></div>
  <div class="game-description-container">About</div>
  <ul class="game-stat-container"><li class="game-stat"><p>Active</p><p>500</p></li>
  <li class="game-stat"><p>Visits</p><p id="game-visits-count">5.0K+</p></li></ul>
  <div class="game-badges-list">Badges</div></div>`;
const badge = (id: number, name: string) => ({
  id,
  displayName: name,
  enabled: true,
  created: AGO(9000),
  statistics: { pastDayAwardedCount: 3, awardedCount: 400, winRatePercentage: 0.25 },
});
const event = (id: string, title: string, start: number, end: number) => ({
  id,
  title,
  eventTime: { startUtc: IN(start), endUtc: IN(end) },
});

test('an experience: numbers that go on, the next event, and the badges of a friend', async ({ visit, complaints }) => {
  let playing = 480;
  const page = await visit('/games/20/Tower', shell(GAME, ME), {
    'games /v1/games/votes': { data: [] },
    'games /v1/games': () => {
      playing += 20;
      return { data: [experience(200, 'Tower', { playing })] };
    },
    'apis /virtual-events/v2/universes/200': ({ url }: { url: URL }) => ({
      data: url.searchParams.has('endsBefore')
        ? [event('1', 'Old party', -50, -48)]
        : [event('3', 'Late party', 90, 91), event('2', 'Next party', 3, 4)],
    }),
    'develop /v2/universes/200/places': { data: [] },
    'badges /v1/universes/200/badges': { data: [badge(1, 'Climber'), badge(2, 'Diver')] },
    'badges /v1/users/7/badges/awarded-dates': { data: [{ badgeId: 1, awardedDate: AGO(50) }] },
    'badges /v1/users/9/badges/awarded-dates': { data: [{ badgeId: 2, awardedDate: AGO(70) }] },
    'friends /v1/users/7/friends/find': { PageItems: [{ id: 9 }], NextCursor: null },
    'friends /v1/users/7/friendsWhoPlayed': { data: [] },
    'users /v1/users': { data: [{ id: 9, name: 'ann', displayName: 'Ann' }] },
  });
  await expect(page.locator('.rn-next-event')).toContainText('Next event in 3 hours');
  await expect(page.locator('.rn-next-event')).toContainText('Next party');
  await page.getByRole('button', { name: 'Past events' }).click();
  await expect(page.getByRole('dialog')).toContainText('Old party');
  await page.keyboard.press('Escape');

  // Coming back to the tab asks again, but not within ten seconds. A number that Roblox rounded stays rounded.
  const players = page.locator('.game-stat p').nth(1);
  const back = async () => {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    return Number(await players.textContent());
  };
  await expect.poll(back, { timeout: 25_000, intervals: [1000] }).toBeGreaterThan(500);
  await expect(page.locator('#game-visits-count')).toHaveText('5.0K+');
  await expect(page.locator('.rn-live')).toHaveText(/^\+\d+$/);

  const badges = page.getByRole('region', { name: 'Badges' });
  await badges.getByRole('button', { name: 'Compare with a friend' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ann' }).click();
  await expect(badges).toContainText('Ann won it 3 days ago');
  await badges.getByRole('combobox', { name: 'Filter' }).focus();
  await page.keyboard.press('End');
  await expect(badges.getByRole('link', { name: 'Diver' })).toBeVisible();
  await expect(badges.getByRole('link', { name: 'Climber' })).toHaveCount(0);
  await badges.getByRole('button', { name: 'Stop comparing with Ann' }).click();
  await expect(badges.getByRole('link', { name: 'Climber' })).toBeVisible();
  expect(complaints).toEqual([]);
});
