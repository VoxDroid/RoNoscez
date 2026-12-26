import type { Locator, Page } from '@playwright/test';
import { expect, newShell, shell, test } from './support.ts';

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
    [...document.querySelectorAll('#HomeContainer [id]')]
      .map((element) => ({ id: element.id, box: element.getBoundingClientRect() }))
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

test('rows can be dragged into another order, and long titles fit', async ({ visit, context, stored, complaints }) => {
  const face = (tone: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="#${tone}"/></svg>`;
  await context.route('https://tr.rbxcdn.com/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: face(route.request().url().slice(-6)) }),
  );
  const row = (id: string, title: string, tones: string[]) =>
    `<div id="${id}"><div data-testid="section-header">${title}</div>${tones.map((tone) => `<img src="https://tr.rbxcdn.com/${tone}">`).join('')}</div>`;
  const page = await visit(
    '/home',
    shell(
      `<div id="HomeContainer">${[
        row('friends', '<h2>Friends (12)</h2>', ['cc8877', '88aacc', 'ddbb66']),
        row('standout', '<h2>Standout Games</h2><span>Curated games shaping what’s next for Roblox and everybody on it</span>', [
          '55aa77',
          '9977cc',
        ]),
        row('continue', '<h2>Continue</h2>', ['778899']),
        row('favorites', '<h2>Favorites</h2>', []),
      ].join('')}</div>`,
      ME,
    ),
  );
  await page.getByRole('button', { name: 'Arrange rows' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Standout Games', { exact: true })).toBeVisible();
  const body = dialog.locator('.rn-dialog-body');
  expect(await body.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  const order = () => dialog.locator('strong').allTextContents();
  const middle = async (index: number) => {
    const box = await dialog.locator('.rn-grip').nth(index).boundingBox();
    return [(box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2] as const;
  };
  const drag = async (from: number, to: number) => {
    await page.mouse.move(...(await middle(from)));
    const [x, y] = await middle(to);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 8 });
  };
  await drag(0, 2);
  // Nothing is decided while the row is still in the hand.
  expect(await stored('rows')).toBeUndefined();
  await page.mouse.up();
  expect(await order()).toEqual(['Standout Games', 'Continue', 'Friends', 'Favorites']);
  expect(await topDown(page)).toEqual(['standout', 'continue', 'friends', 'favorites']);
  await drag(3, 0);
  await page.mouse.up();
  expect(await order()).toEqual(['Favorites', 'Standout Games', 'Continue', 'Friends']);
  await drag(1, 1);
  await page.mouse.up();
  expect(await order()).toEqual(['Favorites', 'Standout Games', 'Continue', 'Friends']);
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

/** The notes box sits in a closed shadow root, so tests reach it the way people do: with the mouse. */
const pressNotes = async (page: Page) => {
  const notes = page.locator('.rn-notes');
  await expect(notes).toBeVisible();
  await notes.click({ position: { x: 20, y: 12 } });
};

test('a profile shows friends in common and keeps a private note', async ({ visit, stored, complaints }) => {
  const page = await visit('/users/5/profile', PROFILE, {
    'users /v1/users/5': { id: 5, name: 'builder', displayName: 'Builder', created: ISO },
    'friends /v1/users/5/': { count: 12 },
    'friends /v1/user/following-exists': { followings: [] },
    'inventory /v1/users/5/assets/collectibles': { data: [] },
    'avatar /v2/avatar/users/5/avatar': { assets: [] },
    'groups /v1/users/7/groups/roles': { data: [] },
    'groups /v1/users/5/groups/roles': { data: [] },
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

  await pressNotes(page);
  await page.keyboard.type('Met in Kite Island <b>');
  await expect.poll(() => stored('note:profile:5')).toBe('Met in Kite Island <b>');
  await page.reload();
  await pressNotes(page);
  await page.keyboard.press('Control+End');
  await page.keyboard.type('!');
  // Leaving right after a key saves that key too.
  await page.goto('about:blank');
  await expect.poll(() => stored('note:profile:5')).toBe('Met in Kite Island <b>!');
  expect(complaints).toEqual([]);
});

test('a script in the page does not come across notes and pins, and cannot change them', async ({ visit, store, stored }) => {
  const notes = { 'note:profile:5': 'private-words', 'note:profile:6': 'more-words' };
  const pins = [{ universeId: 1, placeId: 10, name: 'Pinned Kite' }];
  await store({ ...notes, pins });
  const page = await visit('/users/5/profile', PROFILE);
  await expect(page.locator('.rn-notes')).toBeVisible();
  const seen = await page.evaluate(async () => {
    const wait = () => new Promise((resolve) => setTimeout(resolve, 400));
    const notes = document.querySelector('.rn-notes') as HTMLElement;
    const root = String(notes.shadowRoot);
    notes.click();
    // Going from profile to profile must not help either.
    history.pushState(null, '', '/users/6/profile');
    await wait();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    await wait();
    // A made-up card, a made-up pointer and a press by a script.
    document.body.insertAdjacentHTML(
      'beforeend',
      '<a id="bait" href="/games/999/x"><img><span class="game-card-name">Bait</span></a>',
    );
    document.querySelector('#bait')?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    for (const button of document.querySelectorAll<HTMLElement>('.rn button')) button.click();
    await wait();
    return { root, text: document.documentElement.outerHTML };
  });
  expect(seen.root).toBe('null');
  for (const secret of ['private-words', 'more-words', 'Pinned Kite']) expect(seen.text).not.toContain(secret);
  for (const [key, note] of Object.entries(notes)) expect(await stored(key)).toBe(note);
  expect(await stored('pins')).toEqual(pins);
});

test('two tabs with the same note do not undo each other', async ({ visit, stored, worker }) => {
  const one = await visit('/users/5/profile', PROFILE);
  await pressNotes(one);
  await one.keyboard.type('first');
  await expect.poll(() => stored('note:profile:5')).toBe('first');
  const two = await visit('/users/5/profile', PROFILE);
  await pressNotes(two);
  await two.keyboard.press('Control+End');
  await two.keyboard.type(' second');
  await expect.poll(() => stored('note:profile:5')).toBe('first second');
  // The cursor is still in the first tab's box.
  await one.bringToFront();
  await one.keyboard.press('Control+End');
  await one.keyboard.type('!');
  await expect.poll(() => stored('note:profile:5')).toBe('first second!');
  await worker.evaluate(() => chrome.storage.local.clear());
  await one.keyboard.type('new');
  await expect.poll(() => stored('note:profile:5')).toBe('new');
});

test('a page that keeps the locks to itself cannot stop anything from being saved', async ({ visit, stored }) => {
  const page = await visit('/games/10/Kite-Island', EXPERIENCE, SERVICES);
  await page.evaluate(() => void navigator.locks.request('ronoscez:pins', () => new Promise(() => undefined)));
  await page.locator('.rn-experience-facts').getByRole('button', { name: 'Pin' }).click();
  await expect.poll(async () => ((await stored('pins')) as unknown[])?.length).toBe(1);
});

test('an old tab says that it cannot save any more after the extension was updated', async ({ visit, worker }) => {
  const page = await visit('/users/5/profile', PROFILE);
  await pressNotes(page);
  await worker.evaluate(() => chrome.runtime.reload()).catch(() => undefined);
  await page.waitForTimeout(1000);
  await page.keyboard.type('too late');
  await expect(page.locator('.rn-toast')).toContainText('RoNoscez was updated');
  // What was written is nowhere else, so it stays on the screen.
  await page.waitForTimeout(1000);
  await expect(page.locator('.rn-notes')).toBeVisible();
});

const card = (id: number) =>
  `<li class="game-card" style="list-style:none"><a class="game-card-link" href="/games/${id}/Name"><div class="game-card-thumb-container" style="width:150px;height:150px;background:#555"></div><span class="game-card-name">Game ${id}</span></a></li>`;

test('the buttons of a card sit on that card, also far down a page and from the keyboard', async ({ visit, stored }) => {
  const page = await visit(
    '/charts',
    shell(`<div style="height:3000px"></div>${card(10)}${card(20)}<div style="height:2000px"></div>`),
    {
      'apis /universes/v1/places/20/universe': { universeId: 2 },
    },
  );
  const bar = page.getByRole('toolbar');
  const second = page.getByRole('link', { name: 'Game 20' });
  await second.scrollIntoViewIfNeeded();
  await expect(async () => {
    await page.mouse.move(5, 5);
    await second.hover();
    await expect(bar).toBeVisible({ timeout: 500 });
  }).toPass();
  const picture = await second.locator('.game-card-thumb-container').boundingBox();
  const buttons = await bar.boundingBox();
  if (!picture || !buttons) throw new Error('Nothing on the screen');
  expect(buttons.y).toBeGreaterThanOrEqual(picture.y);
  expect(buttons.y + buttons.height).toBeLessThan(picture.y + picture.height);
  expect(buttons.x + buttons.width).toBeLessThanOrEqual(picture.x + picture.width);

  await page.mouse.move(5, 5);
  await page.getByRole('link', { name: 'Game 10' }).focus();
  await page.keyboard.press('Tab');
  expect(await focused(page)).toBe('Play');
  // One stop for all buttons, then on to the next card.
  await page.keyboard.press('Tab');
  await expect(second).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  expect(await focused(page)).toBe('Pin');
  await page.keyboard.press('Enter');
  await expect.poll(() => stored('pins')).toEqual([{ universeId: 2, placeId: 20, name: 'Game 20' }]);
  await page.keyboard.press('Escape');
  await expect(second).toBeFocused();

  // The browser scrolls to a card that gets the focus from far away. The buttons come along.
  await page.evaluate(() => {
    (document.activeElement as HTMLElement).blur();
    scrollTo(0, 0);
  });
  await expect(bar).toBeHidden();
  await second.focus();
  await page.waitForTimeout(500);
  await expect(bar).toBeVisible();
  const box = await second.locator('.game-card-thumb-container').boundingBox();
  const moved = await bar.boundingBox();
  expect(Math.abs((moved?.y ?? -999) - (box?.y ?? 0))).toBeLessThan(20);
});

const EXPERIENCE = shell(
  `<div id="game-detail-meta-data" data-universe-id="1" data-place-id="10" data-root-place-id="10" data-place-name="Kite Island"></div>
   <div id="game-details-play-button-container"><button>Play</button></div>
   <div class="game-about-tab-container"><div class="game-description-container">About</div><div class="game-badges-list">Badges of Roblox</div></div>
   <div id="game-instances" class="tab-pane"></div><button id="after">After</button>`,
  ME,
);
const NEAR = '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0';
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
      { id: NEAR, playing: 5, maxPlayers: 10, ping: 200, fps: 60, friendCount: 2 },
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
  // The column has the space below At a glance, so the numbers bring none of their own on top of it.
  const under = await page.evaluate(() => {
    const bottom = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().bottom ?? Number.NaN;
    return bottom('.rn-about-panels') - bottom('.rn-about-panels .rn-facts');
  });
  expect(under).toBe(0);
  const servers = page.locator('.rn-servers .rn-row');
  await expect(servers).toHaveCount(3);
  await expect(servers.first()).toContainText('2 friends');
  await watchLauncher(page);
  await servers.first().getByRole('button', { name: 'Join' }).click();
  expect(await launched(page)).toEqual([[10, NEAR]]);
  await expect.poll(async () => ((await stored('servers')) as unknown[])?.length).toBe(1);
  expect(complaints).toEqual([]);
});

test('on a phone, what there is to say about a server lies on nothing, and Join is as wide in every row', async ({ visit }) => {
  const server = (id: string, friendCount: number, fps: number) => ({
    id,
    playing: 45,
    maxPlayers: 48,
    ping: 1200,
    fps,
    friendCount,
  });
  const page = await visit('/games/10/Kite-Island', EXPERIENCE, {
    ...SERVICES,
    'games /v2/games/10/servers/Public': { data: [server('quiet', 0, 60), server('busy', 6, 20)] },
  });
  await expect(page.locator('.rn-servers .rn-two .rn-row')).toHaveCount(3);
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    const rows = await page.locator('.rn-servers .rn-two .rn-row').evaluateAll((all) =>
      all.map((row) => {
        const box = (selector: string) => row.querySelector(selector)?.getBoundingClientRect() as DOMRect;
        return { free: box('.rn-tags').left - box('.rn-row-text').right, join: box(':scope > .rn-button:last-child').width };
      }),
    );
    for (const { free } of rows) expect(free).toBeGreaterThanOrEqual(0);
    expect(new Set(rows.map(({ join }) => join)).size).toBe(1);
  }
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
  const page = await visit(
    '/transactions',
    shell(
      '<div id="transactions-web-app"><div class="user-transactions-container"><div class="container-header">Roblox</div></div></div>',
      ME,
    ),
    {
      'apis /transaction-records/v1/users/7/transactions': ({ url }: { url: URL }) => {
        asked++;
        // Nothing was given away in trades.
        if (url.searchParams.get('transactionType') !== 'Purchase') return { data: [] };
        return { data: [purchase(75, 'Kite Island'), purchase(25, 'Other')], nextPageCursor: null };
      },
    },
  );
  await page.getByRole('tab', { name: 'Lifetime spending' }).click();
  const start = page.getByRole('button', { name: 'Add it all up' });
  await expect(start).toBeVisible();
  expect(asked).toBe(0);
  await start.click();
  await expect(page.locator('.rn-spending')).toContainText('Kite Island');
  await expect(page.locator('.rn-sum-total')).toContainText('100');
  // Next to the ones among the biggest purchases.
  const lines = page.locator('.rn-month .rn-entry');
  await expect(lines).toHaveCount(2);
  await page.locator('.rn-share', { hasText: 'Kite Island' }).click();
  await expect(lines).toHaveCount(1);
  // The tools above the list go on a second line instead of out of a narrow window.
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1360, height: 900 });
  // The next time it is simply there.
  const before = asked;
  await page.reload();
  await page.getByRole('tab', { name: 'Lifetime spending' }).click();
  await expect(lines).toHaveCount(2);
  expect(asked).toBe(before);
  expect(complaints).toEqual([]);
});

test('the avatar search hides cards, and a trade says who gets more', async ({ visit, complaints }) => {
  const card = (name: string) => `<li class="item-card"><div class="item-card-name">${name}</div></li>`;
  const editor = await visit(
    '/my/avatar',
    shell(
      `<div class="tab-content rbx-tab-content"><ul id="avatar-items-container">${card('Red Hat')}${card('Shoes')}</ul></div>`,
      ME,
    ),
  );
  await editor.getByRole('searchbox', { name: 'Search your items' }).fill('hat');
  await expect(editor.getByText('Shoes')).toBeHidden();
  await expect(editor.getByText('Red Hat')).toBeVisible();
  await expect(editor.getByText('1 of 2')).toBeVisible();

  const offer = (value: string) =>
    `<div class="trade-list-detail-offer"><span class="text-robux-lg robux-line-value">${value}</span></div>`;
  const trade = await visit('/trades', shell(`<div>${offer('1,000')}${offer('1,250')}</div>`, ME));
  await expect(trade.getByText('You get 250 more (25%)')).toBeVisible();
  expect(complaints).toEqual([]);
});

test('a profile says when a friend was last online', async ({ visit, store, complaints }) => {
  const at = Date.now() - 3 * 3_600_000;
  await store({
    seen: { userId: 7, at: Date.now(), asked: Date.now(), people: { '7:5': { at, game: 'Kite Island', placeId: 1 } } },
  });
  const page = await visit('/users/5/profile', PROFILE, {
    'users /v1/users/5': { id: 5, name: 'builder', displayName: 'Builder', created: ISO },
    'friends /v1/users/5/': { count: 12 },
    'friends /v1/user/following-exists': { followings: [] },
    'inventory /v1/users/5/assets/collectibles': { data: [] },
    'avatar /v2/avatar/users/5/avatar': { assets: [] },
    'groups /v1/users/': { data: [] },
    'apis /profile-insights-api/v1/multiProfileInsights': { userInsights: [] },
  });
  const pill = page.getByText('Last online 3 hours ago');
  await expect(pill).toBeVisible();
  await expect(pill).toHaveAttribute('title', /Was playing Kite Island/);
  expect(complaints).toEqual([]);
});

const MENU = `<style>
  body{overflow:auto scroll}
  #header{position:fixed;z-index:1010;inset:0 0 auto;height:40px}
  .left-nav{position:fixed;top:40px;left:0;width:289px;height:600px;z-index:1001}
  .left-nav>div{width:289px;height:100%;overflow-y:auto}
  .left-nav ul{list-style:none;margin:0;padding:0 16px}
  .left-nav li a{display:flex;align-items:center;position:relative;width:256px;height:40px}
  .size-1000{width:40px;height:40px;margin-left:4px}
  #container-main{margin-left:289px;height:3000px}
  </style>
  <div class="rbx-navbar-header" style="display:flex"><div style="display:flex"><div class="navbar-header"><a id="logo">Logo</a></div></div></div>`;
const NAV = `<div class="left-nav"><div><nav><ul>
  <li><a href="/home"><span class="size-1000">H</span><span>Home page</span></a></li>
  <li><a href="/friends"><span class="size-1000">F</span><span>Friends</span></a></li></ul></nav></div></div>`;
const withMenu = (content: string) =>
  shell(content, ME)
    .replace('<div id="header">', `<div id="wrap" class="logged-in">${NAV}</div><div id="header">${MENU}`)
    .replace('id="container-main"', 'id="container-main" class="container-main"')
    .replace('<body class="', '<body class="logged-in ');

test('the menu folds to its icons, opens under the pointer, and stays folded on the next page', async ({ visit, complaints }) => {
  const page = await visit('/home', withMenu('<p id="text">text</p>'));
  const left = (selector: string) =>
    page.evaluate((name) => document.querySelector(name)?.getBoundingClientRect().left, selector);
  const edge = () => page.evaluate(() => document.querySelector('.left-nav')?.getBoundingClientRect().right);
  const toggle = page.getByRole('button', { name: 'Menu on the left' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const icon = await left('.size-1000');
  await toggle.click();
  await expect.poll(edge).toBe(80);
  await expect.poll(() => left('#container-main')).toBe(80);
  // The icons stay exactly where they were, and nothing sticks out to the right.
  expect(await left('.size-1000')).toBe(icon);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.mouse.move(40, 65);
  await expect.poll(edge).toBe(289);
  expect(await left('#container-main')).toBe(80);
  await page.mouse.move(700, 300);
  await expect.poll(edge).toBe(80);
  await page.reload();
  await expect.poll(edge).toBe(80);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(toggle).toBeHidden();
  await expect.poll(edge).toBe(289);
  expect(complaints).toEqual([]);
});

test('a newer page of Roblox, and the links at its bottom, move with the menu as well', async ({ visit, complaints }) => {
  const html = newShell('<p>text</p>', { menu: NAV }).replace('<div id="header">', `<div id="header">${MENU}`);
  const page = await visit('/my/messages', html);
  const left = () =>
    page.evaluate(() =>
      ['#container-main', '.left-nav-offset:has(footer)'].map(
        (name) => document.querySelector(name)?.getBoundingClientRect().left,
      ),
    );
  await expect.poll(left).toEqual([289, 289]);
  await page.getByRole('button', { name: 'Menu on the left' }).click();
  await expect.poll(left).toEqual([80, 80]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(complaints).toEqual([]);
});

test('your communities are sorted on the screen and by the Tab key, and a dialog closes with Escape', async ({
  visit,
  complaints,
}) => {
  const item = (id: number) =>
    `<a class="groups-list-item" href="/communities/${id}/x"><div class="group-list-item-info"><b>C${id}</b><p>members</p></div></a>`;
  const group = (id: number, memberCount: number, role: string, rank: number) => ({
    group: { id, name: `C${id}`, memberCount },
    role: { name: role, rank },
  });
  const page = await visit(
    '/communities/1/x',
    shell(
      `<div class="groups-list-search">search</div><div class="groups-list-items-container"><div>${[1, 2, 3].map(item).join('')}</div></div>
       <div class="group-profile-header"><h1>C1</h1></div>`,
      ME,
    ),
    {
      'groups /v1/users/7/groups/roles': { data: [group(1, 5, 'Fan', 1), group(2, 900, 'Owner', 255), group(3, 50, 'Staff', 9)] },
      'groups /v1/groups/1/roles': { roles: [{ name: 'Fan', rank: 1, memberCount: 5 }] },
      'groups /v1/groups/1': { id: 1, name: 'C1', memberCount: 5 },
      'groups /v2/groups': { data: [] },
      'groups /v1/user/groups/pending': { data: [] },
      'games /v2/groups/1/games': { data: [] },
    },
  );
  // By hand, because the extension does not listen to what a script in the page does.
  await page.getByLabel('Sort').focus();
  await page.keyboard.press('m');
  await expect(page.getByLabel('Sort')).toHaveValue('members');
  const seen = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('a.groups-list-item')]
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .map((entry) => entry.textContent),
    );
  expect(await seen()).toEqual(['C2members · Owner', 'C3members · Staff', 'C1members · Fan']);
  await page.getByLabel('Sort').focus();
  await page.keyboard.press('Tab');
  expect(await focused(page)).toBe('Folders');
  await page.keyboard.press('Tab');
  expect(await focused(page)).toBe('C2members · Owner');
  // As a tip of Roblox does.
  await page.evaluate(() =>
    document.addEventListener('keydown', (event) => event.key === 'Escape' && event.preventDefault(), true),
  );
  await page.getByRole('button', { name: '1 rank' }).click();
  await expect(page.getByRole('dialog')).toContainText('Fan 1 · you');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('dialog.rn')).toHaveCount(0);
  expect(complaints).toEqual([]);
});
