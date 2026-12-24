import { $, $$, textOf } from '../../../support/feature.ts';

export const DETAILS = 'catalog /v1/catalog/items/*/details';

/** An answer of the catalog about one item. */
export function item(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 100,
    itemType: 'Asset',
    name: 'Fine Hat',
    itemCreatedUtc: '2020-01-05T12:00:00Z',
    creatorName: 'Roblox',
    price: 1000,
    lowestResalePrice: 5000,
    favoriteCount: 12345,
    isOffSale: false,
    totalQuantity: 2000,
    unitsAvailableForConsumption: 15,
    collectibleItemId: 'abc-123',
    itemRestrictions: ['Collectible'],
    ...extra,
  };
}

/** The numbers in a panel, as label and value. */
export function read(root: string): [string, string][] {
  return $$(`${root} .rn-fact`).map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))]);
}

/** A storage change made by another tab. */
export async function saveElsewhere(entries: Record<string, unknown>): Promise<void> {
  await chrome.storage.local.set(entries);
}

export const pause = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
