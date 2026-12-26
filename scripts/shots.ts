/**
 * Takes the pictures of the README and the website on Roblox itself, signed out.
 * Usage: node scripts/shots.ts   (after a build)
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';

const out = resolve('docs/images');
const extension = resolve('dist/chrome');
await mkdir(out, { recursive: true });

const profile = await mkdtemp(join(tmpdir(), 'ronoscez-shots-'));
const context = await chromium.launchPersistentContext(profile, {
  ...(process.env['RN_CHROMIUM'] ? { executablePath: process.env['RN_CHROMIUM'] } : { channel: 'chromium' }),
  headless: !process.env['RN_CHROMIUM'],
  locale: 'en-US',
  // A hidden browser draws rarely, so a picture would show things half faded in.
  reducedMotion: 'reduce',
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1.5,
  args: [
    ...(process.env['RN_CHROMIUM'] ? ['--headless=new'] : []),
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
  ],
});

const save = async (name: string, image: Buffer) => {
  const { width, height, size } = await sharp(image)
    .webp({ quality: 82 })
    .toFile(join(out, `${name}.webp`));
  console.log(`${name}: ${width} x ${height}, ${Math.round(size / 1000)} kB`);
};

/** Opens a page with nothing next to it: a browser draws hidden tabs rarely. */
async function open(address: string, wait: (page: Page) => Locator): Promise<Page> {
  const page = await context.newPage();
  for (const other of context.pages()) if (other !== page) await other.close();
  await page.goto(address, { waitUntil: 'domcontentloaded' });
  await wait(page).first().waitFor({ timeout: 60_000 });
  // The bar that asks about cookies is not part of what is shown.
  await page.addStyleTag({ content: '.cookie-banner-wrapper, #cookie-banner-wrapper { display: none !important }' });
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
  await page.waitForTimeout(1500);
  return page;
}

const settle = (page: Page) => page.waitForTimeout(1500);
/** The same part once more as a narrow window has it, for the website on a phone. Nobody could read the wide one there. */
async function small(page: Page, name: string, part: string, room: number): Promise<void> {
  await page.setViewportSize({ width: 640, height: 800 });
  await settle(page);
  await lift(page.locator(part), room);
  await settle(page);
  await save(`${name}-small`, await page.screenshot());
  await page.setViewportSize({ width: 1280, height: 800 });
  await settle(page);
}
/** Moves this part to the top, under the header of Roblox. */
const lift = (locator: Locator, room: number) =>
  locator.first().evaluate((element, space) => scrollBy(0, element.getBoundingClientRect().top - space), room);

try {
  const game = 'https://www.roblox.com/games/920587237/Adopt-Me';
  let page = await open(game, (at) => at.locator('.rn-experience-facts .rn-fact'));
  await lift(page.locator('.rn-experience-facts'), 90);
  // The badges come when they are close to the screen.
  await page.locator('.rn-badges .rn-row img').first().waitFor({ timeout: 20_000 });
  await settle(page);
  await save('experience', await page.screenshot());
  await small(page, 'experience', '.rn-experience-facts', 80);

  page = await open(`${game}#!/game-instances`, (at) => at.locator('.rn-servers .rn-row'));
  await lift(page.locator('.rn-servers'), 80);
  await settle(page);
  await save('servers', await page.screenshot());
  await small(page, 'servers', '.rn-servers', 80);
  await lift(page.locator('.rn-servers'), 80);

  await page.keyboard.press('Control+k');
  await page.locator('.rn-palette input').pressSequentially('tower', { delay: 40 });
  await page.getByRole('option').filter({ hasText: 'Tower' }).first().waitFor();
  await settle(page);
  await save('search', await page.screenshot());
  await small(page, 'search', '.rn-palette', 60);

  page = await open('https://www.roblox.com/catalog/1365767/Valkyrie-Helm', (at) => at.locator('.rn-chart-line'));
  await lift(page.locator('.rn-item-history'), 90);
  await settle(page);
  await save('history', await page.screenshot());
  await small(page, 'history', '.rn-item-history', 80);

  // The profile of the founder of Roblox, whose collection is public.
  page = await open('https://www.roblox.com/users/156/profile', (at) => at.getByRole('button', { name: /RAP/ }));
  await page.getByRole('button', { name: /RAP/ }).click();
  // Where the pointer rests, an item says more about itself, over the ones around it.
  await page.mouse.move(2, 600);
  await settle(page);
  await save('collectibles', await page.screenshot());

  const id = context.serviceWorkers()[0]?.url().split('/')[2];
  page = await open(`chrome-extension://${id}/options.html`, (at) => at.locator('.cards'));
  await save('settings', await page.screenshot());
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
