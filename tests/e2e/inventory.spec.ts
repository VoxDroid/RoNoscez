import { expect, shell, test } from './support.ts';

const thing = (assetId: number, assetName: string, day: number) => ({ assetId, assetName, created: `2026-01-0${day}T12:00:00Z` });
const kinds = (...all: [number, string][]) => all.map(([id, displayName]) => ({ id, displayName, type: 'AssetType' }));

const answers = {
  'inventory /v1/users/42/categories': {
    categories: [
      { displayName: 'Accessories', items: kinds([8, 'Head'], [42, 'Face']) },
      { displayName: 'Hair', items: kinds([41, 'Hair']) },
    ],
  },
  'inventory /v2/users/42/inventory/8': { data: [thing(1, 'Red Hat', 1), thing(2, 'Blue Hat', 3)] },
  'inventory /v2/users/42/inventory/42': { data: [thing(3, 'Smile', 4)] },
  'inventory /v2/users/42/inventory/41': { data: [thing(4, 'Curls', 2)] },
  'catalog /v1/catalog/items/details': ({ body }: { body: unknown }) => ({
    data: (body as { items: { id: number }[] }).items.map(({ id }) => ({
      id,
      itemType: 'Asset',
      name: `Thing ${id}`,
      itemCreatedUtc: '2020-01-05T12:00:00Z',
      creatorName: 'Roblox',
      price: id * 10,
      lowestResalePrice: 0,
      favoriteCount: 0,
      isOffSale: false,
      totalQuantity: 0,
      unitsAvailableForConsumption: 0,
      itemRestrictions: [],
    })),
  }),
  'thumbnails /v1/batch': { data: [] },
};

const html = shell(
  `<div id="inventory-container"><h1>Inventory</h1>
  <div class="assets-explorer-main-content">Roblox, one kind at a time</div></div>`,
);

test('a whole inventory is searched and filtered on its page, with the keyboard alone', async ({ visit, complaints }) => {
  const page = await visit('/users/42/inventory', html, answers);
  const bar = page.locator('.rn-inventory-bar');
  const view = page.locator('.rn-inventory');
  const theirs = page.locator('.assets-explorer-main-content');
  const names = view.locator('.rn-tile-name');
  const search = bar.getByRole('searchbox');
  await expect(theirs).toBeVisible();
  await expect(view).toBeHidden();

  await search.focus();
  await page.keyboard.type('hat');
  await expect(names).toHaveText(['Blue Hat', 'Red Hat']);
  await expect(search).toBeFocused();
  await expect(theirs).toBeHidden();
  await expect(view.getByRole('status')).toHaveText('2 of 4');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await expect(names).toHaveText(['Smile', 'Blue Hat', 'Curls', 'Red Hat']);
  await expect(view.locator('.rn-facts')).toContainText('Costs today');
  await expect(view.locator('.rn-wait')).toHaveCount(0);

  // On from the search box with Tab: the two choices, the button, and then the chips.
  const accessories = view.getByRole('button', { name: /^Accessories/ });
  const toggle = bar.getByRole('button');
  for (const next of [bar.getByLabel('Availability'), bar.getByLabel('Sort by'), toggle, accessories]) {
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(accessories).toHaveAttribute('aria-pressed', 'true');
  await expect(accessories).toBeFocused();
  await expect(names).toHaveText(['Smile', 'Blue Hat', 'Red Hat']);

  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const face = view.getByRole('button', { name: /^Face/ });
  await expect(face).toBeFocused();
  await page.keyboard.press('Space');
  await expect(face).toHaveAttribute('aria-pressed', 'true');
  await expect(names).toHaveText(['Smile']);
  await page.keyboard.press('Space');
  await expect(names).toHaveText(['Smile', 'Blue Hat', 'Red Hat']);

  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(view.locator('.rn-tile').first()).toBeFocused();

  await toggle.focus();
  await expect(toggle).toHaveText('Back to one kind at a time');
  await page.keyboard.press('Enter');
  await expect(theirs).toBeVisible();
  await expect(view).toBeHidden();
  await expect(toggle).toHaveText('Show everything');
  await expect(toggle).toBeFocused();
  expect(complaints).toEqual([]);
});

test('the search is on your own inventory too, which the menu opens without a number', async ({ visit, complaints }) => {
  const own = html.replace(
    '<meta name="csrf-token"',
    '<meta name="user-data" data-userid="42" data-name="tester"><meta name="csrf-token"',
  );
  const page = await visit('/users/inventory', own, answers);
  await page.getByRole('searchbox', { name: 'Search this inventory' }).fill('hat');
  await expect(page.locator('.rn-inventory .rn-tile-name')).toHaveText(['Blue Hat', 'Red Hat']);
  expect(complaints).toEqual([]);
});
