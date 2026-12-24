import { readFile } from 'node:fs/promises';
import { expect, shell, test } from './support.ts';

test('a switch works at once in a page that is already open, and is remembered', async ({ settings, visit, stored }) => {
  const page = await visit('/communities/7/x', shell('<div class="group-profile-header"><h1>x</h1></div>'), {
    'groups /v1/groups/7': { id: 7, name: 'x', memberCount: 1234 },
  });
  await expect(page.getByText('1,234 members')).toBeVisible();
  await settings.getByRole('link', { name: 'Communities' }).click();
  await settings.getByRole('switch').first().click();
  await expect(page.getByText('1,234 members')).toHaveCount(0);
  await settings.reload();
  await expect(settings.getByRole('switch').first()).not.toBeChecked();
  expect(await stored('settings')).toEqual({ communityFacts: { on: false } });
  await settings.getByRole('switch').first().click();
  await expect(page.getByText('1,234 members')).toBeVisible();
});

test('search finds a setting, and the menu leads back', async ({ settings }) => {
  await settings.getByRole('searchbox').fill('badge');
  await expect(settings.getByRole('switch', { name: 'Badges' })).toBeVisible();
  await settings.getByRole('link', { name: 'Experiences' }).click();
  await expect(settings.getByRole('searchbox')).toHaveValue('');
  await expect(settings.getByRole('heading', { name: 'Experiences' })).toBeVisible();
});

test('a backup brings everything back after deleting it', async ({ settings, store, stored }) => {
  await store({ pins: [{ universeId: 1, placeId: 10, name: 'Kite <Island>' }], notes: { 'profile:5': 'hi' } });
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
  await expect(settings.getByRole('status')).toHaveText('Everything is deleted');
  expect(await stored('pins')).toBeUndefined();

  const load = async (buffer: Buffer) => {
    const choosing = settings.waitForEvent('filechooser');
    await settings.getByRole('button', { name: 'Load a file' }).click();
    await settings.getByRole('button', { name: 'Press again to replace' }).click();
    await (await choosing).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer });
  };
  await load(Buffer.from('not a backup'));
  await expect(settings.getByRole('status')).toContainText('not');
  expect(await stored('pins')).toBeUndefined();
  await load(backup);
  await expect.poll(() => stored('notes')).toEqual({ 'profile:5': 'hi' });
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
