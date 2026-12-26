import type { Locator, Page } from '@playwright/test';
import { friendMenu, friendTile } from '../support/friend.ts';
import { expect, shell, test } from './support.ts';

const ME = { user: 7 };

const ISO = '2025-01-02T03:04:05Z';

/** Friends on Home. Their menu comes the way the one of Roblox does: made when the pointer arrives, at the end of the page. */
const FRIENDS = `<div id="HomeContainer" style="padding:40px">${friendTile(9, 'Ann')}${friendTile(8, 'Bob')}</div>
<template id="menu">${friendMenu('Ann')}</template>
<script>
  let menu;
  let closing;
  const stay = () => clearTimeout(closing);
  const go = () => {
    closing = setTimeout(() => {
      menu?.remove();
      menu = undefined;
    }, 300);
  };
  for (const tile of document.querySelectorAll('.friends-carousel-tile > div')) {
    tile.addEventListener('mouseenter', () => {
      stay();
      menu?.remove();
      const box = tile.getBoundingClientRect();
      menu = document.querySelector('#menu').content.firstElementChild.cloneNode(true);
      menu.style.cssText = 'position:fixed;left:' + (box.left + 120) + 'px;top:' + (box.top + 10) + 'px';
      menu.querySelector('button').addEventListener('click', () => (document.body.dataset.chat = 'pressed'));
      menu.addEventListener('mouseenter', stay);
      menu.addEventListener('mouseleave', go);
      document.body.append(menu);
    });
    tile.addEventListener('mouseleave', go);
  }
</script>`;

test("a friend on Home has one window, with what is known and Roblox's buttons", async ({ visit, complaints }) => {
  const page = await visit('/home', shell(FRIENDS, ME), {
    'users /v1/users/9': { id: 9, name: 'ann', displayName: 'Ann', created: ISO },
    'users /v1/users/8': { id: 8, name: 'bob', displayName: 'Bob', created: ISO },
    'friends /v1/users/9/friends/count': { count: 12 },
    'friends /v1/users/9/followers/count': { count: 3400 },
    'friends /v1/users/9/followings/count': { count: 1 },
    'apis /profile-insights-api/v1/multiProfileInsights': { userInsights: [] },
  });
  await page.getByRole('link', { name: 'Ann' }).hover();
  const menu = page.getByRole('dialog');
  await expect(menu).toContainText('@ann');
  await expect(menu).toContainText('3.4K');
  await expect(menu.getByRole('button', { name: 'Chat' })).toBeVisible();
  // No second window next to it, also not after a while.
  await page.waitForTimeout(500);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  // The pointer goes into the window, over what we added, to the button of Roblox.
  await menu.getByText('@ann').hover();
  await page.waitForTimeout(500);
  await menu.getByRole('button', { name: 'Chat' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-chat', 'pressed');

  // The menu of the next friend is about that one.
  await page.getByRole('link', { name: 'Bob' }).hover();
  await expect(menu).toContainText('@bob');
  await expect(menu.locator('.rn-peek-in')).toHaveCount(1);
  expect(complaints).toEqual([]);
});

test('a card of an item shows what is behind it under the pointer', async ({ visit, complaints }) => {
  const page = await visit(
    '/catalog',
    shell('<div class="item-card-container" style="width:150px"><a href="/catalog/100/Fine-Hat">Fine Hat</a></div>', ME),
    {
      'catalog /v1/catalog/items/100/details': {
        id: 100,
        itemType: 'Asset',
        name: 'Fine Hat',
        creatorName: 'Roblox',
        description: 'A very fine hat.',
        lowestResalePrice: 5000,
        totalQuantity: 2000,
        collectibleItemId: 'abc',
        itemRestrictions: ['Collectible'],
      },
      'apis /marketplace-items/v1/items/details': [{ collectibleItemId: 'abc', sales: 500 }],
      'apis /marketplace-sales/v1/item/abc/resale-data': {
        priceDataPoints: [],
        volumeDataPoints: [],
        recentAveragePrice: 4000,
      },
    },
  );
  await page.getByRole('link', { name: 'Fine Hat' }).hover();
  const peek = page.getByRole('tooltip');
  await expect(peek).toContainText('A very fine hat.');
  await expect(peek).toContainText('Average sale');
  await expect(peek).toContainText('Sold');
  await page.keyboard.press('Escape');
  await expect(peek).toBeHidden();
  expect(complaints).toEqual([]);
});

test('an item that is off sale says when it was last on sale, in line with its price', async ({ visit, complaints }) => {
  const page = await visit(
    '/catalog/100/Fine-Hat',
    shell(
      `<div class="price-row-container"><div class="price-container-text"><div class="item-first-line">This item is not currently for sale.</div></div></div>
       <div id="asset-resale-data-container"></div>`,
      ME,
    ),
    {
      'catalog /v1/catalog/items/100/details': {
        id: 100,
        itemType: 'Asset',
        name: 'Fine Hat',
        price: 250,
        isOffSale: true,
        collectibleItemId: 'abc',
      },
      'catalog /v1/assets/100/bundles': { data: [] },
      'apis /marketplace-items/v1/items/details': [{ collectibleItemId: 'abc', offSaleDeadline: '2026-01-05T12:00:00Z' }],
    },
  );
  const line = page.locator('.price-container-text .rn-last-sale');
  await expect(line).toContainText('Last on sale');
  await expect(line).toContainText('2026');
  await expect(line).toContainText('250');
  const middle = async (selector: string) => {
    const box = await line.locator(selector).boundingBox();
    return box ? box.y + box.height / 2 : Number.NaN;
  };
  expect(Math.abs((await middle('time')) - (await middle('.rn-robux')))).toBeLessThan(1.5);
  expect(complaints).toEqual([]);
});

/** A badge and a community as they are on a profile, and a stand-in for the launcher of Roblox. */
const PROFILE = `<div id="content" style="padding:40px"><button type="button">Before</button>
  <div class="base-tile" style="width:150px"><a class="flex flex-col" href="/badges/5/Name" title="Climber">Climber</a></div>
  <div class="base-tile" style="width:150px;margin-top:260px"><a class="flex flex-col" href="/communities/7/Name" title="Builders">Builders</a></div>
  <p style="height:200px">Nothing here</p></div>
<script>window.Roblox = { GameLauncher: { joinMultiplayerGame: (place) => (document.body.dataset.joined = place) } };</script>`;

const TOWER = {
  id: 200,
  rootPlaceId: 20,
  name: 'Tower',
  creator: { id: 1, name: 'Builder', type: 'User' },
  playing: 1234,
  visits: 5000,
  maxPlayers: 20,
  created: ISO,
  updated: ISO,
};

const ABOUT = {
  'badges /v1/badges/5': {
    id: 5,
    displayName: 'Climber',
    displayDescription: 'Reach the top.',
    enabled: true,
    created: ISO,
    statistics: { pastDayAwardedCount: 3, awardedCount: 400, winRatePercentage: 0.25 },
    awardingUniverse: { id: 200, name: 'Tower', rootPlaceId: 20 },
  },
  'games /v1/games': { data: [TOWER] },
  'groups /v1/groups/7': { id: 7, name: 'Builders', memberCount: 12, owner: { userId: 1, displayName: 'Ann' } },
  'games /v2/groups/7/games': {
    data: [{ id: 200, name: 'Tower', rootPlace: { id: 20 }, placeVisits: 5000, created: ISO, updated: ISO }],
    nextPageCursor: null,
  },
  'groups /v1/users/7/groups/roles': { data: [] },
};

/** The pointer goes from the link into the window bit by bit, so it crosses the gap between them. */
async function walk(page: Page, from: Locator, to: Locator): Promise<void> {
  const [start, end] = await Promise.all([from.boundingBox(), to.boundingBox()]);
  if (!start || !end) throw new Error('Not on the screen');
  await page.mouse.move(start.x + 20, start.y + start.height - 2);
  await page.mouse.move(end.x + 20, end.y + 20, { steps: 20 });
}

test('the pointer can go into the card about a badge and press its buttons', async ({ visit, complaints }) => {
  const page = await visit('/users/9/profile', shell(PROFILE, ME), ABOUT);
  const link = page.getByRole('link', { name: 'Climber' });
  const card = page.locator('.rn-peek');
  await link.hover();
  await expect(card).toContainText('1,234 playing');
  await walk(page, link, card);
  // Longer than the pointer may be on its way.
  await page.waitForTimeout(600);
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-joined', '20');
  await expect(card.getByRole('link', { name: 'Open experience' })).toHaveAttribute('href', '/games/20/experience');
  await page.getByText('Nothing here').hover();
  await expect(card).toBeHidden();
  expect(complaints).toEqual([]);
});

test('the keyboard reaches the buttons of a card and gets back, and Escape closes it', async ({ visit, complaints }) => {
  const page = await visit('/users/9/profile', shell(PROFILE, ME), ABOUT);
  const badge = page.getByRole('link', { name: 'Climber' });
  const card = page.locator('.rn-peek');
  const play = card.getByRole('button', { name: 'Play' });
  const open = card.getByRole('link', { name: 'Open experience' });
  await page.getByRole('button', { name: 'Before' }).focus();
  await page.keyboard.press('Tab');
  await expect(badge).toBeFocused();
  await expect(card).toContainText('1,234 playing');
  await page.keyboard.press('Tab');
  await expect(play).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(open).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(badge).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(badge).toBeFocused();
  // Past the card, the page goes on where the card is.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(card).toContainText('Tower');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Builders' })).toBeFocused();
  await expect(card).toContainText('By Ann');
  await expect(card).toHaveCount(1);
  expect(complaints).toEqual([]);
});

test('the pointer can go into the card about a community and on to its page', async ({ visit, complaints }) => {
  const page = await visit('/users/9/profile', shell(PROFILE, ME), ABOUT);
  const link = page.getByRole('link', { name: 'Builders' });
  const card = page.locator('.rn-peek');
  await link.hover();
  await expect(card).toContainText('By Ann');
  await expect(card.getByRole('button', { name: 'Play' })).toBeVisible();
  await walk(page, link, card);
  await page.waitForTimeout(600);
  await card.getByRole('link', { name: 'Ask to join on its page' }).click();
  await expect(page).toHaveURL('https://www.roblox.com/communities/7/community');
  expect(complaints).toEqual([]);
});

test('a fast way over many friends shows nothing until the pointer rests', async ({ visit, complaints }) => {
  const names = ['Ann', 'Bob', 'Cal', 'Dee', 'Eve'];
  const tiles = names.map((name, index) => friendTile(9 - index, name)).join('');
  const asked: string[] = [];
  const page = await visit('/home', shell(FRIENDS.replace(/(padding:40px">).*?(<\/div>\n<template)/s, `$1${tiles}$2`), ME), {
    'users /v1/users/': ({ url }: { url: URL }) => {
      asked.push(url.pathname);
      const id = Number(url.pathname.split('/')[3]);
      return { id, name: `friend${id}`, displayName: names[9 - id], created: ISO };
    },
  });
  // Every card that ever comes, also one that is gone again at once.
  await page.evaluate(() => {
    new MutationObserver((changes) => {
      for (const node of changes.flatMap((change) => [...change.addedNodes])) {
        if (node instanceof Element && node.matches('.rn-peek-in, .rn-peek')) {
          document.body.dataset['cards'] = String(Number(document.body.dataset['cards'] ?? 0) + 1);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  const places = await Promise.all(names.map((name) => page.getByRole('link', { name }).boundingBox()));
  for (const place of places) {
    if (!place) throw new Error('Not on the screen');
    await page.mouse.move(place.x + 10, place.y + place.height / 2);
  }
  await expect(page.getByRole('dialog')).toContainText('@friend5');
  await page.waitForTimeout(500);
  await expect(page.locator('body')).toHaveAttribute('data-cards', '1');
  await expect(page.locator('.rn-peek-in')).toHaveCount(1);
  expect(asked.filter((path) => path !== '/v1/users/5')).toEqual([]);
  expect(complaints).toEqual([]);
});
