import { expect, shell, test } from './support.ts';

const ME = { user: 7 };
const ISO = '2025-01-02T03:04:05Z';

/** A friend on Home whose menu comes the way the one of Roblox does: made when the pointer arrives, at the end of the page. */
const FRIENDS = `<div id="HomeContainer"><div class="friends-carousel-tile">
  <div id="trigger" aria-haspopup="dialog" style="display:inline-block;padding:8px">
    <a href="/users/9/profile">Ann's picture</a></div>
  <div class="friends-carousel-display-name">Ann</div></div></div>
<script>
  const trigger = document.querySelector('#trigger');
  let menu;
  let closing;
  const stay = () => clearTimeout(closing);
  const go = () => {
    closing = setTimeout(() => {
      menu?.remove();
      menu = undefined;
      trigger.removeAttribute('aria-controls');
    }, 300);
  };
  trigger.addEventListener('mouseenter', () => {
    stay();
    if (menu) return;
    const box = trigger.getBoundingClientRect();
    menu = document.createElement('div');
    menu.id = 'radix-:r1:';
    menu.setAttribute('role', 'dialog');
    menu.style.cssText = 'position:fixed;width:240px;left:' + box.left + 'px;top:' + box.bottom + 'px';
    menu.innerHTML = '<div class="friend-tile-dropdown"><ul><li><button type="button" class="friend-tile-dropdown-button">Chat</button></li></ul></div>';
    menu.querySelector('button').addEventListener('click', () => (document.body.dataset.chat = 'pressed'));
    menu.addEventListener('mouseenter', stay);
    menu.addEventListener('mouseleave', go);
    trigger.setAttribute('aria-controls', menu.id);
    document.body.append(menu);
  });
  trigger.addEventListener('mouseleave', go);
</script>`;

test("a friend on Home has one window, with what is known and Roblox's buttons", async ({ visit, complaints }) => {
  const page = await visit('/home', shell(FRIENDS, ME), {
    'users /v1/users/9': { id: 9, name: 'ann', displayName: 'Ann', created: ISO },
    'friends /v1/users/9/friends/count': { count: 12 },
    'friends /v1/users/9/followers/count': { count: 3400 },
    'friends /v1/users/9/followings/count': { count: 1 },
    'apis /profile-insights-api/v1/multiProfileInsights': { userInsights: [] },
  });
  await page.getByRole('link', { name: "Ann's picture" }).hover();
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
