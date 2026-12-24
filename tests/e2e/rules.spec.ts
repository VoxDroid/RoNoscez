import { hidingRule } from '../../src/features/home/hidden.ts';
import { expect, shell, test } from './support.ts';

const link = '<a href="https://www.roblox.com/games/20/x">x</a>';
const hidden = { hidden: [{ universeId: 2, placeId: 20, name: 'x' }] };

test('hides cards of hidden experiences but never a paid one', async ({ visit, store }) => {
  await store(hidden);
  const page = await visit(
    '/charts',
    shell(`
      <ul><li class="game-card sponsored-game"><div data-testid="game-tile" id="paid-around">${link}</div></li></ul>
      <div class="game-card"><div data-testid="game-tile" id="paid-beside">${link}</div><span class="sponsored-label">Ad</span></div>
      <div class="game-card" id="paid-inside">${link}<span class="game-card-native-ad">Ad</span></div>
      <div class="game-card" id="outer"><div data-testid="game-tile" id="inner">${link}</div></div>
      <div class="game-card" id="other"><a href="/games/200/x">y</a></div>`),
  );
  await expect(page.locator('#outer')).toBeHidden();
  await expect(page.locator('#inner')).toBeHidden();
  for (const id of ['paid-around', 'paid-beside', 'paid-inside', 'other']) await expect(page.locator(`#${id}`)).toBeVisible();
  expect(hidingRule([20])).toContain('display:none');
});

test('tidies up only what was chosen, and undoes it at once', async ({ visit, store }) => {
  await store({ settings: { declutter: { on: true, robux: false, footer: true } } });
  const page = await visit(
    '/catalog',
    shell('<div class="catalog-header"></div><a class="buy-robux">Buy</a><div class="app-download-banner">Get the app</div>'),
  );
  await expect(page.locator('#footer-container')).toBeHidden();
  await expect(page.locator('.app-download-banner')).toBeHidden();
  await expect(page.locator('.buy-robux')).toBeVisible();
  await store({ settings: {} });
  await expect(page.locator('#footer-container')).toBeVisible();
  await expect(page.locator('.app-download-banner')).toBeVisible();
});

test('streamer mode blurs private things until the pointer is on them', async ({ visit, store }) => {
  await store({ settings: { streamerMode: { on: true }, exactRobux: { on: false } } });
  const page = await visit('/home', shell('<div id="HomeContainer"></div>', { user: 7 }));
  const balance = page.locator('#nav-robux-amount');
  await expect(balance).toHaveCSS('filter', 'blur(9px)');
  await balance.hover();
  await expect(balance).toHaveCSS('filter', 'none');
});

test('colours change what Roblox itself uses, and only while the feature is on', async ({ visit, store }) => {
  await store({ settings: { theme: { on: true, accent: '#ff8800', black: true } } });
  const page = await visit('/home', shell('<div id="HomeContainer"></div>'));
  const read = () =>
    page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--color-action-emphasis-background').trim());
  await expect.poll(read).toBe('#ff8800');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await store({ settings: {} });
  await expect.poll(read).toBe('');
});
