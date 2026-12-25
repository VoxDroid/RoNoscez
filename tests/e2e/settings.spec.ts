import { readFile } from 'node:fs/promises';
import { expect, shell, test } from './support.ts';

test('a switch works at once in a page that is already open, and is remembered', async ({ settings, visit, stored }) => {
  const page = await visit('/communities/7/x', shell('<div class="group-profile-header"><h1>x</h1></div>'), {
    'groups /v1/groups/7': { id: 7, name: 'x', memberCount: 12345 },
  });
  await expect(page.getByText('12,345 members')).toBeVisible();
  await settings.getByRole('link', { name: 'Communities' }).click();
  await settings.getByRole('switch').first().click();
  await expect(page.getByText('12,345 members')).toHaveCount(0);
  await settings.reload();
  await expect(settings.getByRole('switch').first()).not.toBeChecked();
  expect(await stored('settings')).toEqual({ communityFacts: { on: false } });
  await settings.getByRole('switch').first().click();
  await expect(page.getByText('12,345 members')).toBeVisible();
});

test('search finds a setting, and the menu leads back', async ({ settings }) => {
  await settings.getByRole('searchbox').fill('badge');
  await expect(settings.getByRole('switch', { name: 'Badges', exact: true })).toBeVisible();
  await settings.getByRole('link', { name: 'Experiences' }).click();
  await expect(settings.getByRole('searchbox')).toHaveValue('');
  await expect(settings.getByRole('heading', { name: 'Experiences' })).toBeVisible();
});

test('a backup brings everything back after deleting it', async ({ settings, store, stored }) => {
  await store({ pins: [{ universeId: 1, placeId: 10, name: 'Kite <Island>' }], 'note:profile:5': 'hi' });
  await settings.getByRole('link', { name: 'Your data' }).click();
  await expect(settings.getByText('Kite <Island>')).toBeVisible();
  const saving = settings.waitForEvent('download');
  await settings.getByRole('button', { name: 'Save a file' }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toMatch(/^ronoscez-\d{4}-\d\d-\d\d\.json$/);
  const backup = await readFile(await file.path());

  const erase = settings.getByRole('button', { name: 'Delete everything' });
  await erase.dblclick();
  await settings.getByRole('button', { name: 'Press again to delete' }).waitFor();
  expect(await stored('pins')).toHaveLength(1);
  await settings.waitForTimeout(600);
  await settings.getByRole('button', { name: 'Press again to delete' }).click();
  await expect(settings.locator('.rn-live')).toHaveText('Everything is deleted');
  expect(await stored('pins')).toBeUndefined();

  const load = async (buffer: Buffer) => {
    const choosing = settings.waitForEvent('filechooser');
    await settings.getByRole('button', { name: 'Load a file' }).click();
    await settings.getByRole('button', { name: 'Press again to replace' }).click();
    await (await choosing).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer });
  };
  await load(Buffer.from('not a backup'));
  await expect(settings.locator('.rn-live')).toContainText('not');
  expect(await stored('pins')).toBeUndefined();
  await load(backup);
  await expect.poll(() => stored('note:profile:5')).toBe('hi');
  await expect(settings.getByText('Kite <Island>')).toBeVisible();
});

test('nothing sticks out of the toolbar window', async ({ settings }) => {
  await settings.setViewportSize({ width: 420, height: 600 });
  await settings.goto(`${settings.url().split('#')[0]}?popup`);
  for (const link of await settings.getByRole('navigation').getByRole('link').all()) {
    await link.click();
    expect(await settings.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(420);
  }
});

test('right after installing it says what it keeps, and takes a no', async ({ context, worker, stored }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${new URL(worker.url()).host}/options.html?welcome`);
  const dialog = page.getByRole('dialog', { name: 'Before you start' });
  await expect(dialog).toBeVisible();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await dialog.getByRole('button', { name: 'Do not keep these' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => ((await stored('settings')) as { lastOnline?: unknown })?.lastOnline).toEqual({ on: false });
});

test('nothing sticks out of a narrow window, and a contrast theme still shows which switch is on', async ({ settings }) => {
  for (const width of [390, 320]) {
    await settings.setViewportSize({ width, height: 700 });
    expect(await settings.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await settings.setViewportSize({ width: 1280, height: 800 });
  await settings.emulateMedia({ forcedColors: 'active' });
  const outline = (at: number) =>
    settings
      .getByRole('switch')
      .nth(at)
      .evaluate((element) => getComputedStyle(element).boxShadow);
  expect(await outline(0)).not.toBe('none');
});
