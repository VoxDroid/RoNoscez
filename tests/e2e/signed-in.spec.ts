import type { Locator, Page } from '@playwright/test';
import { expect, shell, test } from './support.ts';

const ME = { user: 7 };
const ISO = '2025-01-02T03:04:05Z';
const HOME = shell(
  `<div id="HomeContainer"><div class="place-list-container">
    <div id="friends"><h2>Friends (12)</h2><p>row</p></div>
    <div id="continue"><h2>Continue</h2><p>row</p></div>
    <div id="ads" data-testid="sponsored-row"><h2>Sponsored</h2><p>row</p></div>
    <div id="picks"><h2>Today’s Picks</h2><p>row</p></div></div></div>`,
  ME,
);

/** Element ids from top to bottom, as they are on the screen. */
const topDown = (page: Page) =>
  page.evaluate(() =>
    ['friends', 'continue', 'ads', 'picks']
      .map((id) => ({ id, box: (document.getElementById(id) as HTMLElement).getBoundingClientRect() }))
      .filter(({ box }) => box.height > 0)
      .sort((a, b) => a.box.top - b.box.top)
      .map(({ id }) => id),
  );
const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent);

test('Home keeps the order and the hidden rows that were chosen', async ({ visit, complaints }) => {
  const page = await visit('/home', HOME);
  await page.getByRole('button', { name: 'Arrange rows' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Move Today’s Picks up' }).click();
  await dialog.getByRole('button', { name: 'Move Today’s Picks up' }).click();
  await dialog.getByRole('button', { name: 'Move Today’s Picks up' }).click();
  // At the top "up" is off, so the focus goes to "down" instead of getting lost.
  expect(await focused(page)).toBe('Move Today’s Picks down');
  await dialog.getByRole('switch', { name: 'Show Friends' }).click();
  await expect(dialog.getByRole('switch', { name: 'Show Sponsored' })).toHaveCount(0);
  expect(await topDown(page)).toEqual(['picks', 'continue', 'ads']);
  await page.reload();
  await expect.poll(() => topDown(page)).toEqual(['picks', 'continue', 'ads']);
  await page.getByRole('button', { name: 'Arrange rows' }).click();
  await page.getByRole('button', { name: 'Back to Roblox’s order' }).click();
  expect(await topDown(page)).toEqual(['friends', 'continue', 'ads', 'picks']);
  expect(complaints).toEqual([]);
});

test('the quick search works with the keyboard alone', async ({ visit, store, complaints }) => {
  await store({ pins: [{ universeId: 1, placeId: 10, name: 'Pinned Kite' }] });
  const page = await visit('/home', HOME, {
    'apis /search-api/omni-search': {
      searchResults: [{ contents: [{ universeId: 3, rootPlaceId: 30, name: 'Kite Island', playerCount: 5 }] }],
    },
    'users /v1/usernames/users': { data: [{ id: 9, name: 'kite', displayName: 'Kite' }] },
    'groups /v1/groups/search/lookup': { data: [] },
  });
  await expect(page.getByRole('button', { name: 'Arrange rows' })).toBeVisible();
  await page.keyboard.press('Control+k');
  const input = page.getByRole('combobox');
  await expect(input).toBeFocused();
  await input.pressSequentially('kite', { delay: 20 });
  await expect(page.getByRole('option')).toHaveCount(3);
  await expect(page.getByRole('option', { selected: true })).toContainText('Pinned Kite');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { selected: true })).toContainText('Kite Island');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/games/30/experience');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Arrange rows' })).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(input).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(input).toHaveCount(0);
  expect(complaints).toEqual([]);
});

test('the balance is exact, and the menu has a way to the settings', async ({ visit, context }) => {
  const page = await visit('/home', HOME);
  await expect(page.locator('.rn-balance')).toHaveText('1,234');
  await expect(page.locator('#nav-robux-amount')).toBeHidden();
  const opened = context.waitForEvent('page');
  await page.locator('#settings-popover-menu').getByRole('button', { name: 'RoNoscez' }).click();
  await expect((await opened).getByRole('heading', { name: 'RoNoscez' })).toBeVisible();
});

const PROFILE = shell(
  '<div class="user-profile-header"><h1>Builder</h1></div><section class="profile-currently-wearing"><h2>Currently Wearing</h2></section>',
  ME,
);

test('a profile shows friends in common and keeps a private note', async ({ visit, stored, complaints }) => {
  const page = await visit('/users/5/profile', PROFILE, {
    'users /v1/users/5': { id: 5, name: 'builder', displayName: 'Builder', created: ISO },
    'inventory /v1/users/5/assets/collectibles': { data: [] },
    'avatar /v2/avatar/users/5/avatar': { assets: [] },
    'apis /profile-insights-api/v1/multiProfileInsights': {
      userInsights: [
        {
          targetUser: 5,
          profileInsights: [
            { mutualFriendInsight: { mutualFriends: { 8: { username: 'kim', displayName: 'Kim' } } }, insightCase: 1 },
          ],
        },
      ],
    },
  });
  await page.getByRole('button', { name: '1 mutual friend' }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Kim' })).toHaveAttribute('href', '/users/8/profile');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '1 mutual friend' })).toBeFocused();

  await page.getByRole('button', { name: 'Add a note' }).click();
  await page.keyboard.type('Met in Kite Island <b>');
  await expect.poll(() => stored('notes')).toEqual({ 'profile:5': 'Met in Kite Island <b>' });
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue('Met in Kite Island <b>');
  expect(complaints).toEqual([]);
});

const EXPERIENCE = shell(
  `<div id="game-detail-meta-data" data-universe-id="1" data-place-id="10" data-root-place-id="10" data-place-name="Kite Island"></div>
   <div id="game-details-play-button-container"><button>Play</button></div>
   <div class="game-about-tab-container"><div class="game-description-container">About</div><div class="game-badges-list">Badges of Roblox</div></div>
   <div id="game-instances" class="tab-pane"></div><button id="after">After</button>`,
  ME,
);
const badge = (id: number, name: string, awarded: number) => ({
  id,
  displayName: name,
  enabled: true,
  created: ISO,
  statistics: { pastDayAwardedCount: 1, awardedCount: awarded, winRatePercentage: 0.1 },
});
const SERVICES = {
  'games /v1/games/votes': { data: [{ id: 1, upVotes: 90, downVotes: 10 }] },
  'games /v1/games/10/servers/Public': { data: [{ id: 'full-ish', playing: 5, maxPlayers: 10, ping: 300 }] },
  'games /v2/games/10/servers/Public': {
    data: [
      // Roblox knows who is asking, so its order counts, not the ping of the people inside.
      { id: 'near', playing: 5, maxPlayers: 10, ping: 200, fps: 60, friendCount: 2 },
      { id: 'far', playing: 5, maxPlayers: 10, ping: 40, fps: 60 },
    ],
  },
  'games /v1/games': {
    data: [
      {
        id: 1,
        rootPlaceId: 10,
        name: 'Kite Island',
        creator: { id: 1, name: 'C', type: 'User' },
        visits: 5,
        maxPlayers: 10,
        created: ISO,
        updated: ISO,
      },
    ],
  },
  'badges /v1/universes/1/badges': { data: [badge(1, 'Welcome', 900), badge(2, 'Champion', 3)] },
  'badges /v1/users/7/badges/awarded-dates': { data: [{ badgeId: 1, awardedDate: ISO }] },
  'apis /parental-controls-api': { universeWeeklyScreentimes: [{ universeId: 1, weeklyMinutes: 200 }] },
  'apis /game-passes': { gamePasses: [] },
  'develop /v2/universes/1/places': { data: [] },
};

/** Stands in for Roblox's own launcher and writes down what it is asked. */
const watchLauncher = (page: Page) =>
  page.evaluate(() => {
    const seen: unknown[] = [];
    Object.assign(window, {
      seen,
      Roblox: {
        GameLauncher: { joinGameInstance: (...all: unknown[]) => seen.push(all), joinMultiplayerGame: () => seen.push('any') },
      },
    });
  });
const launched = (page: Page) => page.evaluate(() => (window as unknown as { seen: unknown[] }).seen);
const inside = (locator: Locator) => locator.evaluate((element) => element.contains(document.activeElement));

test('an experience: my week, my badges, and the closest server first', async ({ visit, stored, complaints }) => {
  const page = await visit('/games/10/Kite-Island', EXPERIENCE, SERVICES);
  await expect(page.getByText('3 hr 20 min')).toBeVisible();
  await expect(page.getByText('1 of 2 won')).toBeVisible();
  await expect(page.locator('.game-badges-list')).toBeHidden();
  const servers = page.locator('.rn-servers .rn-row');
  await expect(servers).toHaveCount(2);
  await expect(servers.first()).toContainText('2 friends');
  await watchLauncher(page);
  await servers.first().getByRole('button', { name: 'Join' }).click();
  expect(await launched(page)).toEqual([[10, 'near']]);
  await expect.poll(async () => ((await stored('servers')) as unknown[])?.length).toBe(1);
  expect(complaints).toEqual([]);
});

test('the menu next to quick join behaves like a menu', async ({ visit }) => {
  const page = await visit('/games/10/Kite-Island', EXPERIENCE, SERVICES);
  const more = page.getByRole('button', { name: 'More ways to join' });
  const menu = page.getByRole('menu');
  await more.click();
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await expect(menu).toHaveCount(1);
  await more.click();
  await expect(menu).toHaveCount(0);
  await more.click();
  await page.keyboard.press('Tab');
  await expect(menu).toHaveCount(0);
  // The browser goes on from the button, not from the start of the page.
  expect(await inside(page.locator('.game-about-tab-container'))).toBe(true);
});

test('spending is added up only when asked', async ({ visit, complaints }) => {
  let asked = 0;
  const purchase = (amount: number, place: string) => ({
    created: ISO,
    agent: { name: 'Seller' },
    details: { name: 'x', type: 'DeveloperProduct', place: { name: place, universeId: 1 } },
    currency: { amount: -amount },
  });
  const page = await visit('/transactions', shell('<div id="transactions-web-app">Roblox</div>', ME), {
    'apis /transaction-records/v1/users/7/transactions': () => {
      asked++;
      return { data: [purchase(75, 'Kite Island'), purchase(25, 'Other')], nextPageCursor: null };
    },
  });
  const start = page.getByRole('button', { name: 'Add it up' });
  await expect(start).toBeVisible();
  expect(asked).toBe(0);
  await start.click();
  await expect(page.locator('.rn-spending')).toContainText('Kite Island');
  await expect(page.locator('.rn-spending .rn-fact').first()).toContainText('100');
  expect(complaints).toEqual([]);
});
