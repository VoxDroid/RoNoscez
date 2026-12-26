import { AxeBuilder } from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './support.ts';

const EXPERIENCE = '/games/920587237/Adopt-Me';

async function open(context: BrowserContext, path: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`https://www.roblox.com${path}`, { waitUntil: 'domcontentloaded' });
  return page;
}

/** What Roblox refused, and what stands in our panels. Without it, nobody can tell afterwards who a failure was up to. */
const refused: string[] = [];
test.beforeEach(({ context }) => {
  refused.length = 0;
  const start = Date.now();
  const say = (what: string, url: string) =>
    refused.push(`${((Date.now() - start) / 1000).toFixed(1)} s: ${what} ${url.replace(/\?.*/, '')}`);
  context.on('response', (answer) => {
    if (answer.status() >= 400 && /\.roblox\.com\//.test(answer.url())) say(String(answer.status()), answer.url());
  });
  context.on('requestfailed', (request) => {
    if (/\.roblox\.com\//.test(request.url())) say(String(request.failure()?.errorText), request.url());
  });
});
test.afterEach(async ({ context }, { status, expectedStatus }) => {
  if (status === expectedStatus) return;
  console.log(`Refused by Roblox:\n${refused.join('\n') || 'nothing'}`);
  for (const page of context.pages()) {
    const panels = await page.locator('section.rn-panel').allInnerTexts();
    console.log(`${page.url()}\n${panels.map((text) => `  ${text.replace(/\s+/g, ' ').slice(0, 150)}`).join('\n')}`);
  }
});

/** Every part of the page that RoNoscez drew, checked for WCAG 2.2 AA in both themes. */
async function accessible(page: Page): Promise<void> {
  for (const theme of ['light-theme', 'dark-theme']) {
    await page.evaluate((name) => {
      document.body.classList.remove('light-theme', 'dark-theme');
      document.body.classList.add(name);
    }, theme);
    // What still fades in is paler than it will be.
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .filter(({ effect }) => (effect as KeyframeEffect).target?.closest('.rn'))
        .every((animation) => animation.playState === 'finished'),
    );
    const { violations } = await new AxeBuilder({ page })
      .include('.rn')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const found = violations.flatMap((rule) =>
      rule.nodes.map((node) => `${theme} ${rule.id}: ${node.target.join(' ')} ${node.failureSummary}`),
    );
    expect(found).toEqual([]);
  }
}

test('an experience', async ({ context, complaints }) => {
  const page = await open(context, EXPERIENCE);
  const facts = page.locator('.rn-experience-facts');
  await expect(facts.locator('.rn-fact')).toHaveCount(6);
  await expect(facts).toContainText('383310974');
  await facts.scrollIntoViewIfNeeded();
  await page.locator('.rn-badges').scrollIntoViewIfNeeded();
  await expect(page.locator('.rn-badges .rn-row').first()).toBeVisible();
  await expect(page.locator('.game-badges-list')).toBeHidden();
  await accessible(page);
  await facts.getByRole('button', { name: 'Pin' }).click();
  await expect(facts.getByRole('button', { name: 'Unpin' })).toBeFocused();
  expect(complaints).toEqual([]);
  const charts = await open(context, '/charts');
  await expect(charts.locator('.rn-pins .rn-tile')).toHaveCount(1);
});

test('its servers and passes', async ({ context, complaints }) => {
  const page = await open(context, `${EXPERIENCE}#!/game-instances`);
  await expect(page.locator('.rn-servers .rn-row').first()).toBeVisible();
  const count = await page.locator('.rn-servers .rn-row').count();
  expect(count).toBeGreaterThan(5);
  await accessible(page);
  await page.goto(`https://www.roblox.com${EXPERIENCE}#!/store`);
  await expect(page.locator('.rn-passes')).toBeVisible();
  await accessible(page);
  expect(complaints).toEqual([]);
});

test('a profile', async ({ context, complaints }) => {
  const page = await open(context, '/users/156/profile');
  await expect(page.locator('.user-profile-header .rn-pills')).toContainText('2006');
  await expect(page.locator('.user-profile-header')).toContainText('RAP');
  await accessible(page);
  expect(complaints).toEqual([]);
});

test('a limited item', async ({ context, complaints }) => {
  const page = await open(context, '/catalog/1365767/Valkyrie-Helm');
  await expect(page.locator('.rn-chart')).toBeVisible();
  const plot = page.locator('.rn-chart-plot');
  const caption = page.locator('.rn-chart figcaption');
  const newest = await caption.textContent();
  await plot.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(caption).not.toHaveText(newest ?? '');
  await accessible(page);
  expect(complaints).toEqual([]);
});

test('a community and the marketplace', async ({ context, complaints }) => {
  const page = await open(context, '/communities/7/Roblox');
  await expect(page.locator('.group-profile-header .rn-pills')).toContainText('members');
  await accessible(page);
  await open(context, '/catalog/1365767/Valkyrie-Helm').then((item) => expect(item.locator('.rn-chart')).toBeVisible());
  const market = await open(context, '/catalog');
  await expect(market.locator('.rn-recent-items .rn-tile')).toHaveCount(1);
  await market.locator('.rn-recent-items').getByRole('button', { name: 'Clear' }).click();
  await expect(market.locator('.rn-recent-items')).toHaveCount(0);
  expect(complaints).toEqual([]);
});

test('charts: numbers on hover, and hiding an experience', async ({ context, complaints, stored }) => {
  const page = await open(context, '/charts');
  // All charts at once, in the filters of Roblox.
  await expect(page.locator('.rn-chip').first()).toBeVisible();
  const card = page.locator('a.game-card-link').nth(2);
  const address = (await card.getAttribute('href'))?.match(/\/games\/\d+\//)?.[0] ?? '';
  await card.hover();
  await expect(page.locator('.rn-peek')).toBeVisible();
  await page.locator('.rn-card-actions').getByRole('button', { name: 'Hide' }).click();
  await expect.poll(async () => ((await stored('hidden')) as unknown[] | undefined)?.length).toBe(1);
  await expect(page.locator(`a.game-card-link[href*="${address}"]`).locator('visible=true')).toHaveCount(0);
  expect(complaints).toEqual([]);
});

test('quick search finds an experience', async ({ context, complaints }) => {
  const page = await open(context, '/charts');
  await expect(page.locator('a.game-card-link').first()).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog').getByRole('combobox').fill('adopt me');
  await expect(page.getByRole('option').filter({ hasText: 'Adopt Me' }).first()).toBeVisible();
  await accessible(page);
  expect(complaints).toEqual([]);
});

test('a badge, the products of an experience, and a search through an inventory', async ({ context, complaints }) => {
  test.setTimeout(150_000);
  const [badge, store, inventory] = await Promise.all([
    open(context, '/badges/2124445684/Beesmas-Beeliever'),
    open(context, `${EXPERIENCE}#!/store`),
    open(context, '/users/156/inventory'),
  ]);
  await expect(badge.locator('.rn-badge-facts .rn-fact')).toHaveCount(4);
  await accessible(badge);
  await store.locator('.rn-products').scrollIntoViewIfNeeded();
  // Now and then Roblox leaves this question open. After twelve seconds it is asked once more, up to three times in all.
  await expect(store.locator('.rn-products .rn-fact')).toHaveCount(2, { timeout: 60_000 });
  await store.locator('.rn-products').getByRole('button', { name: 'See all' }).click();
  await expect(store.getByRole('dialog').locator('article').first()).toBeVisible();
  await inventory.getByRole('button', { name: 'Show everything' }).click();
  await expect(inventory.locator('.rn-inventory .rn-tile').first()).toBeVisible();
  await accessible(inventory);
  expect(complaints).toEqual([]);
});
