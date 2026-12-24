import type { Http } from '../core/http.ts';
import { arr, bool, date, type Infer, id, maybe, num, obj, oneOf, or, some, str } from '../core/schema.ts';
import { HOUR, MINUTE, type PageOf, pageOf, url } from './shared.ts';

const type = oneOf('Asset', 'Bundle');

const item = obj({
  id,
  itemType: type,
  name: str,
  itemCreatedUtc: or(date, null),
  creatorName: or(str, ''),
  creatorType: or(oneOf('User', 'Group'), 'User'),
  creatorTargetId: or(num, 0),
  price: maybe(num),
  lowestResalePrice: or(num, 0),
  favoriteCount: or(num, 0),
  isOffSale: or(bool, false),
  totalQuantity: or(num, 0),
  unitsAvailableForConsumption: or(num, 0),
  collectibleItemId: maybe(str),
  itemRestrictions: or(arr(str), []),
});

/** One copy of a limited item. The owner is null when that person keeps their inventory private. */
const copy = obj({ serialNumber: or(num, null), owner: or(obj({ id, type: oneOf('User') }), null), updated: date });

const point = obj({ value: num, date });
const history = obj({ priceDataPoints: some(point), volumeDataPoints: some(point) });

/** What Roblox writes for things that were never for sale, such as prizes. */
const NEVER_SOLD = 1;

export type ItemType = Infer<typeof type>;
export type Item = Infer<typeof item>;
export interface Copy {
  serial: number | null;
  owner: number | null;
  /** When it last changed hands. */
  since: number;
}
export type Point = Infer<typeof point>;

/** Limited items are the ones that people can sell to each other. */
export function isLimited(entry: Item): boolean {
  return entry.itemRestrictions.some((name) => /limited|collectible/i.test(name));
}

/** What something cost before it went off sale, or null. */
export function lastPrice(entry: Item): number | null {
  const { price } = entry;
  return entry.isOffSale && !isLimited(entry) && price !== null && price !== NEVER_SOLD ? price : null;
}

/** What an item costs today, or null when nobody can buy it. */
export function priceOf(entry: Item): number | null {
  if (entry.lowestResalePrice > 0) return entry.lowestResalePrice;
  // Sold out, and no owner is selling. The price is then what it once was, or zero.
  if (isLimited(entry) && entry.unitsAvailableForConsumption <= 0) return null;
  return entry.isOffSale ? null : entry.price;
}

export function items(http: Http) {
  return {
    get: (itemId: number, itemType: ItemType, signal?: AbortSignal) =>
      http.get(url('catalog', `/v1/catalog/items/${itemId}/details`, { itemType }), item, { ttl: MINUTE, signal }),

    async many(entries: { id: number; type: ItemType }[], signal?: AbortSignal): Promise<Item[]> {
      if (entries.length === 0) return [];
      const body = { items: entries.map((entry) => ({ itemType: entry.type, id: entry.id })) };
      return (await http.post(url('catalog', '/v1/catalog/items/details'), body, obj({ data: some(item) }), { signal })).data;
    },

    /** The bundles that an asset is part of. */
    async bundles(assetId: number, signal?: AbortSignal): Promise<{ id: number; name: string }[]> {
      const address = url('catalog', `/v1/assets/${assetId}/bundles`, { limit: 100, sortOrder: 'Asc' });
      return (await http.get(address, pageOf(obj({ id, name: str })), { ttl: 10 * MINUTE, signal })).data;
    },

    /** The copies of a limited item, a hundred at a time. */
    async copies(assetId: number, sortOrder: 'Asc' | 'Desc', cursor: string | null, signal?: AbortSignal): Promise<PageOf<Copy>> {
      const address = url('inventory', `/v2/assets/${assetId}/owners`, { limit: 100, sortOrder, cursor });
      const { data, next } = await http.get(address, pageOf(copy), { ttl: 5 * MINUTE, signal });
      return {
        data: data.map(({ serialNumber, owner, updated }) => ({
          // Older copies have none, or a zero.
          serial: serialNumber || null,
          owner: owner?.id ?? null,
          since: updated,
        })),
        next,
      };
    },

    /** When an asset last changed. Bundles do not have this. */
    async updated(assetId: number, signal?: AbortSignal): Promise<number> {
      const address = url('economy', `/v2/assets/${assetId}/details`);
      return (await http.get(address, obj({ Updated: date }), { ttl: HOUR, signal })).Updated;
    },

    /** Daily average price and number of sales, oldest first. */
    async history(collectibleItemId: string, signal?: AbortSignal): Promise<{ prices: Point[]; sales: Point[] }> {
      const address = url('apis', `/marketplace-sales/v1/item/${encodeURIComponent(collectibleItemId)}/resale-data`);
      const { priceDataPoints, volumeDataPoints } = await http.get(address, history, { ttl: 10 * MINUTE, signal });
      const oldestFirst = (a: Point, b: Point) => a.date - b.date;
      return { prices: priceDataPoints.sort(oldestFirst), sales: volumeDataPoints.sort(oldestFirst) };
    },
  };
}
