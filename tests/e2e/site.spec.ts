import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { type Browser, test as base, chromium, expect, type Page } from '@playwright/test';

const ADDRESS = 'https://voxdroid.github.io/RoNoscez/';
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

interface Options {
  width?: number;
  height?: number;
  still?: boolean;
  dark?: boolean;
  path?: string;
  scripts?: boolean;
  /** The size of text that somebody chose in the browser. */
  text?: number;
}

/** The website as GitHub serves it, from `dist/site`, without the extension. */
const test = base.extend<{ open: (options?: Options) => Promise<Page> }, { chrome: Browser }>({
  chrome: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the names from this pattern.
    async ({}, use) => {
      const browser = await chromium.launch(process.env['RN_CHROMIUM'] ? { executablePath: process.env['RN_CHROMIUM'] } : {});
      await use(browser);
      await browser.close();
    },
    { scope: 'worker' },
  ],
  open: async ({ chrome }, use) => {
    const problems: string[] = [];
    await use(async ({ width = 1280, height = 800, still = false, dark = false, path = '', scripts = true, text = 16 } = {}) => {
      const context = await chrome.newContext({
        viewport: { width, height },
        reducedMotion: still ? 'reduce' : 'no-preference',
        colorScheme: dark ? 'dark' : 'light',
        javaScriptEnabled: scripts,
      });
      const page = await context.newPage();
      if (text !== 16) {
        const session = await context.newCDPSession(page);
        await session.send('Page.enable');
        await session.send('Page.setFontSizes', { fontSizes: { standard: text } });
      }
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
      page.on('request', (request) => request.url().startsWith(ADDRESS) || problems.push(`Asked ${request.url()}`));
      await page.route(`${ADDRESS}**`, async (route) => {
        const file = new URL(route.request().url()).pathname.slice('/RoNoscez/'.length) || 'index.html';
        const body = await readFile(join('dist/site', file)).catch(() => null);
        if (body) return route.fulfill({ body, contentType: TYPES[extname(file)] ?? 'text/plain' });
        return route.fulfill({ status: 404, body: await readFile('dist/site/404.html'), contentType: 'text/html' });
      });
      await page.goto(ADDRESS + path);
      return page;
    });
    expect(problems).toEqual([]);
  },
});

const eye = (page: Page) => page.getByRole('button', { name: 'Show what RoNoscez adds to the page' });

test('the eye opens by itself, and stays as somebody leaves it', async ({ open }) => {
  const page = await open();
  await expect(eye(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(eye(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.demo .part').first()).toHaveCSS('opacity', '1');
  // A blink that was already on its way must not undo the press.
  await eye(page).click();
  await expect(eye(page)).toHaveAttribute('aria-pressed', 'false');
  await page.waitForTimeout(6000);
  await expect(eye(page)).toHaveAttribute('aria-pressed', 'false');
  await eye(page).click();
  await expect(page.locator('.demo .caption')).toContainText('Servers');
});

test('nothing moves for people who do not want it', async ({ open }) => {
  const page = await open({ still: true });
  await expect(eye(page)).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(6000);
  await expect(page.locator('.demo .caption')).toContainText('Experiences');
});

for (const { section, name, width } of [
  { section: 'experiences', name: 'Experiences', width: 1280 },
  { section: 'home', name: 'Finding things', width: 1280 },
  { section: 'marketplace', name: 'Marketplace', width: 1280 },
  { section: 'appearance', name: 'Look', width: 1280 },
  // The list is below the drawing here, so that it moves a long way under the pointer.
  { section: 'experiences', name: 'Experiences', width: 900 },
  { section: 'appearance', name: 'Look', width: 900 },
])
  test(`every part that is pressed marks its own line: ${section}, ${width} pixels`, async ({ open }) => {
    const page = await open({ width });
    await page.getByRole('tab', { name }).click();
    for (const part of await page.locator('.place .part').all()) {
      await page.mouse.move(1, 1);
      await page.locator('.place .page').evaluate((drawing) => drawing.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const { x, y, width, height } = (await part.boundingBox()) as { x: number; y: number; width: number; height: number };
      await page.mouse.click(x + width / 2, y + height / 2);
      const marked = page.locator('.feature.pointed');
      await expect(page.locator(`.feature[data-feature="${await part.getAttribute('data-feature')}"]`)).toBeInViewport();
      // The list moves under the pointer meanwhile.
      await page.waitForTimeout(450);
      await expect(marked).toHaveCount(1);
      await expect(marked).toHaveAttribute('data-feature', String(await part.getAttribute('data-feature')));
      await expect(marked).toBeInViewport();
    }
  });

for (const width of [320, 390, 559, 560, 600, 648, 719, 720, 768, 979, 980, 1024, 1440, 2560])
  test(`fits into a window of ${width} pixels`, async ({ open }) => {
    const page = await open({ width, still: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await expect(page.getByRole('link', { name: 'Install', exact: true })).toBeInViewport({ ratio: 1 });
  });

for (const text of [20, 24])
  test(`fits when somebody chose a text of ${text} pixels`, async ({ open }) => {
    const page = await open({ still: true, text });
    await expect(page.locator('body')).toHaveCSS('font-size', `${text * 1.0625}px`);
    for (const width of [320, 340, 390, 720, 760, 840, 980, 1080, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        String(width),
      ).toBe(0);
      await expect(page.getByRole('link', { name: 'Install', exact: true })).toBeInViewport({ ratio: 1 });
    }
  });

for (const [width, height] of [
  [360, 640],
  [390, 664],
] as const)
  test(`the last picture is in sight when it is chosen, ${width} x ${height}`, async ({ open }) => {
    const page = await open({ width, height, still: true });
    const choice = page.locator('.show label').last();
    await choice.evaluate((label) => label.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await choice.click();
    await expect(page.locator('.frames')).toBeInViewport({ ratio: 0.9 });
  });

for (const dark of [false, true])
  test(`can be used by everybody, ${dark ? 'dark' : 'light'}`, async ({ open }) => {
    const page = await open({ dark, still: true });
    for (const tab of ['Experiences', 'Look']) {
      await page.getByRole('tab', { name: tab }).click();
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map(({ id, nodes }) => [id, nodes.length])).toEqual([]);
    }
  });

test('leads to a part of the list, also with the keyboard', async ({ open }) => {
  const page = await open({ path: '#marketplace', still: true });
  const tab = (name: string) => page.getByRole('tab', { name });
  await expect(tab('Marketplace')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Marketplace' })).toBeInViewport();
  await expect(tab('Marketplace')).toBeInViewport();
  await tab('Marketplace').press('ArrowRight');
  await expect(tab('Communities')).toBeFocused();
  await expect(tab('Communities')).toHaveAttribute('aria-selected', 'true');
  expect(new URL(page.url()).hash).toBe('#communities');
  await tab('Communities').press('Home');
  await expect(tab('Experiences')).toBeFocused();
  await tab('Experiences').press('End');
  await expect(tab('Look')).toBeFocused();
  // From there into the list, and only the one that is shown is there for a screen reader.
  await page.keyboard.press('Tab');
  await expect(page.locator('#appearance')).toBeFocused();
  await expect(page.locator('[role=tabpanel]:not([aria-hidden=true])')).toHaveCount(1);
});

test('shows the picture that was chosen, and only that one', async ({ open }) => {
  const page = await open();
  await page.locator('#pictures').scrollIntoViewIfNeeded();
  await page.getByText('Know a good price').click();
  await expect(page.locator('.frames img:visible')).toHaveCount(1);
  await expect(page.locator('.frames img:visible')).toHaveAttribute('data-picture', 'history');
  expect(await page.locator('.frames img:visible').evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBeGreaterThan(
    0,
  );
});

test('says everything without scripts, and shows no switch that does nothing', async ({ open }) => {
  const page = await open({ scripts: false });
  await expect(page.locator('.feature')).toHaveCount(77);
  await expect(page.locator('.feature').last()).toBeVisible();
  await expect(eye(page)).toBeHidden();
  await expect(page.locator('.demo')).toBeHidden();
});
