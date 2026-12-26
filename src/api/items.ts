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
  /** Roblox takes what a membership saves off the price already. This is what it was before. */
  discountInformation: or(obj({ originalPrice: or(num, 0) }), null),
  lowestResalePrice: or(num, 0),
  favoriteCount: or(num, 0),
  isOffSale: or(bool, false),
  totalQuantity: or(num, 0),
  unitsAvailableForConsumption: or(num, 0),
  collectibleItemId: maybe(str),
  itemRestrictions: or(arr(str), []),
  description: or(str, ''),
  taxonomy: or(some(obj({ taxonomyName: str })), []),
  productId: or(id, null),
  offSaleDeadline: or(date, null),
  /** Where it may be sold, as in "ShopAndAllExperiences". */
  saleLocationType: or(str, ''),
  isRecolorable: or(bool, false),
  bundledItems: or(some(obj({ id, type: str })), []),
  /** Which kind of asset, by Roblox's number for it. */
  assetType: or(num, null),
  /** Whether the person who is signed in has it. */
  owned: or(bool, false),
});

/** What the catalogue does not say about things that have a code of their own as something to sell. */
const market = obj({
  collectibleItemId: str,
  /** Zero as well when Roblox does not count it, which is for everything without a limited number of copies. */
  sales: or(num, 0),
  quantityLimitPerUser: or(num, 0),
  universeIds: or(some(id), []),
  /** Also there for things that are off sale, about which the catalogue says nothing. */
  offSaleDeadline: or(date, null),
});

/** One copy of a limited item. The owner is null when that person keeps their inventory private. */
const copy = obj({ serialNumber: or(num, null), owner: or(obj({ id, type: oneOf('User') }), null), updated: date });

const point = obj({ value: num, date });
const history = obj({ priceDataPoints: some(point), volumeDataPoints: some(point), recentAveragePrice: or(num, 0) });

/** Roblox answers for this many at a time. */
const MANY = 100;

/** What Roblox writes for things that were never for sale, such as prizes. */
const NEVER_SOLD = 1;

export type ItemType = Infer<typeof type>;
export type Item = Infer<typeof item>;
export type Market = Infer<typeof market>;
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

/** When the sale ends or ended, or null. Roblox writes the first day of all for "never". */
export function saleEnd(entry: Item, sale: Market | null): number | null {
  return [entry.offSaleDeadline, sale?.offSaleDeadline ?? null].find((time) => time !== null && time > 0) ?? null;
}

/** When something could last be bought from its maker, or null when it still can be, never could or nobody knows. */
export function lastOnSale(entry: Item, sale: Market | null): number | null {
  const end = saleEnd(entry, sale);
  return entry.isOffSale && entry.price !== NEVER_SOLD && end !== null && end <= Date.now() ? end : null;
}

/** What an item costs today, or null when nobody can buy it. */
export function priceOf(entry: Item): number | null {
  const used = entry.lowestResalePrice > 0 ? entry.lowestResalePrice : null;
  // When all copies are sold, the price is what it once was, or zero.
  const soldOut = isLimited(entry) && entry.unitsAvailableForConsumption <= 0;
  const fresh = entry.isOffSale || soldOut ? null : entry.price;
  // While new copies are left, owners sell theirs next to them, mostly for more.
  return used === null || fresh === null ? (used ?? fresh) : Math.min(used, fresh);
}

/** The price for everybody, so that a membership that starts or ends looks like no change of the price. */
export function fullPriceOf(entry: Item): number | null {
  const before = entry.discountInformation?.originalPrice ?? 0;
  return priceOf(before > 0 ? { ...entry, price: before } : entry);
}

export function items(http: Http) {
  return {
    get: (itemId: number, itemType: ItemType, signal?: AbortSignal) =>
      http.get(url('catalog', `/v1/catalog/items/${itemId}/details`, { itemType }), item, { ttl: MINUTE, signal }),

    async many(entries: { id: number; type: ItemType }[], signal?: AbortSignal): Promise<Item[]> {
      const found: Item[] = [];
      for (let start = 0; start < entries.length; start += MANY) {
        const body = { items: entries.slice(start, start + MANY).map((entry) => ({ itemType: entry.type, id: entry.id })) };
        const address = url('catalog', '/v1/catalog/items/details');
        found.push(...(await http.post(address, body, obj({ data: some(item) }), { signal })).data);
      }
      return found;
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

    /** How many were sold and to whom they may be, or null when Roblox says nothing. */
    async market(collectibleItemId: string, signal?: AbortSignal): Promise<Market | null> {
      const address = url('apis', '/marketplace-items/v1/items/details');
      const found = await http.post(address, { itemIds: [collectibleItemId] }, some(market), { signal });
      return found.find((entry) => entry.collectibleItemId === collectibleItemId) ?? null;
    },

    /** Daily average price and number of sales, oldest first, and the average of late. */
    async history(
      collectibleItemId: string,
      signal?: AbortSignal,
    ): Promise<{ prices: Point[]; sales: Point[]; average: number }> {
      const address = url('apis', `/marketplace-sales/v1/item/${encodeURIComponent(collectibleItemId)}/resale-data`);
      const { priceDataPoints, volumeDataPoints, recentAveragePrice } = await http.get(address, history, {
        ttl: 10 * MINUTE,
        signal,
      });
      const oldestFirst = (a: Point, b: Point) => a.date - b.date;
      return {
        prices: priceDataPoints.sort(oldestFirst),
        sales: volumeDataPoints.sort(oldestFirst),
        average: recentAveragePrice,
      };
    },
  };
}
