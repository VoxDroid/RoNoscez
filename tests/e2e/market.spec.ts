import { expect, shell, test } from './support.ts';

const DETAILS = {
  id: 100,
  itemType: 'Asset',
  name: 'Fine Hat',
  price: 1000,
  lowestResalePrice: 5000,
  collectibleItemId: 'abc',
  itemRestrictions: ['Collectible'],
};

/** The box of Roblox under an item: its chart, your copies and the resellers. */
const BOX = `<div id="asset-resale-data-container">
  <div id="price-chart" class="tab-pane">Price Chart of Roblox</div>
  <div id="item-details-limited-inventory-container" class="tab-pane active">Owned Items</div>
  <div id="resellers" class="tab-pane"><button type="button">Buy</button></div>
</div>`;

test('price history takes the place of the chart of Roblox only, and the resellers stay', async ({ visit, complaints }) => {
  const page = await visit('/catalog/100/Fine-Hat', shell(BOX), {
    'catalog /v1/catalog/items/100/details': DETAILS,
    'catalog /v1/assets/100/bundles': { data: [] },
    'apis /marketplace-sales/v1/item/abc/resale-data': {
      priceDataPoints: [{ value: 4000, date: new Date().toISOString() }],
      volumeDataPoints: [],
    },
  });
  await expect(page.locator('.rn-item-history')).toContainText('Average in this period');
  await expect(page.locator('#price-chart')).toBeHidden();
  await expect(page.locator('#item-details-limited-inventory-container')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buy' })).toBeVisible();
  expect(complaints).toEqual([]);
});

test('recently viewed keeps its room from the edge in a narrow window without the other parts', async ({
  visit,
  store,
  complaints,
}) => {
  await store({
    settings: { itemFacts: { on: false }, friendsOwn: { on: false }, itemOwners: { on: false }, itemBundles: { on: false } },
    items: [{ id: 5, type: 'Asset', name: 'Old Hat', at: 1 }],
  });
  const page = await visit('/catalog/100/Fine-Hat', shell(`${BOX}<div id="item-list-container-recommendations"></div>`), {
    'catalog /v1/catalog/items/100/details': { ...DETAILS, itemRestrictions: [] },
  });
  await page.setViewportSize({ width: 600, height: 900 });
  const row = page.locator('.rn-recent-items');
  await expect(row).toBeVisible();
  expect((await row.boundingBox())?.x).toBeGreaterThanOrEqual(9);
  expect(complaints).toEqual([]);
});
