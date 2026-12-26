import type { Item, ItemType, Market } from '../../api/items.ts';
import { fullPriceOf, isLimited, lastOnSale, lastPrice, type Point, priceOf, saleEnd } from '../../api/items.ts';
import { h } from '../../core/dom.ts';
import { ago, day, full, percent, short, wholeDay } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { type Fact, facts } from '../../ui/layout.ts';
import { peek } from '../../ui/peek.ts';
import { robux } from '../../ui/robux.ts';
import { deal } from './history.ts';

export interface ItemLink {
  link: HTMLAnchorElement;
  id: number;
  type: ItemType;
}

/** Cards of items, of Roblox and of our own. In the avatar editor they are switches, and a window would be in the way. */
const CARD = '.item-card-container, .rn-tile';
const EDITOR = '.avatar-item-list';

/** The item that a card is about, or null. */
export function itemAt(target: EventTarget | null): ItemLink | null {
  if (!(target instanceof Element)) return null;
  const card = target.closest(CARD);
  const link = card?.matches('a') ? (card as HTMLAnchorElement) : card?.querySelector<HTMLAnchorElement>('a[href]');
  const [, kind, number] = /\/(catalog|bundles)\/(\d+)(?:\/|$)/.exec(link?.pathname ?? '') ?? [];
  const id = Number(number);
  if (!link || !Number.isSafeInteger(id) || id <= 0 || link.closest(EDITOR)) return null;
  return { link, id, type: kind === 'bundles' ? 'Bundle' : 'Asset' };
}

/** Where something can be bought, in words. Roblox has more names for it than there are differences. */
export function placesOf({ saleLocationType }: Item, market: Market | null): string | null {
  const some = market?.universeIds.length ?? 0;
  if (some > 0) return t('soldIn', full(some));
  if (/^ShopAnd/.test(saleLocationType)) return t('soldEverywhere');
  if (saleLocationType === 'ShopOnly') return t('soldShop');
  return /^Experience/.test(saleLocationType) ? t('soldExperiences') : null;
}

/**
 * What Roblox knows about the sale of something. On its page, Roblox itself says how many copies are left of how many.
 * `dated` means that the last day of the sale is already written elsewhere.
 */
export function saleFacts(item: Item, market: Market | null, onPage = false, dated = false): (Fact | null)[] {
  const { totalQuantity, unitsAvailableForConsumption: left } = item;
  const sales = market?.sales ?? 0;
  // Of what is off sale, only copies of limited items can still be bought.
  const places = item.isOffSale && !isLimited(item) ? null : placesOf(item, market);
  const last = lastOnSale(item, market);
  const end = saleEnd(item, market);
  // What is left of something that is off sale, nobody can buy.
  const offered = left > 0 && !item.isOffSale;
  const said = onPage && offered;
  return [
    totalQuantity > 0 && !said ? { label: t('copies'), value: full(totalQuantity) } : null,
    // When all of them are sold, that says nothing new.
    sales > 0 && sales !== totalQuantity
      ? { label: t('sold'), value: full(sales), hint: totalQuantity > 0 ? percent(sales / totalQuantity) : undefined }
      : null,
    offered && !said ? { label: t('stillThere'), value: full(left) } : null,
    market?.quantityLimitPerUser ? { label: t('limitEach'), value: full(market.quantityLimitPerUser) } : null,
    places === null ? null : { label: t('soldWhere'), value: places },
    last === null || dated ? null : { label: t('lastOnSale'), value: ago(last), hint: day(last) },
    end !== null && end > Date.now() ? { label: t('goesOffSale'), value: ago(end), hint: day(end) } : null,
  ];
}

/** How the cheapest copy compares with what was paid of late. */
export function averageFact(item: Item, average: number): Fact | null {
  if (average <= 0) return null;
  const difference = deal(fullPriceOf(item), average);
  return {
    label: t('averagePrice'),
    value: robux(Math.round(average)),
    hint: difference === null ? undefined : t(difference < 0 ? 'dealBelow' : 'dealAbove', percent(Math.abs(difference))),
  };
}

/** The last day on which somebody sold one, and for how much. The days are in order. Zero is how free ones were given out. */
export function lastSoldFact(prices: readonly Point[]): Fact | null {
  const last = prices.findLast(({ value }) => value > 0);
  return last
    ? {
        label: t('lastSold'),
        value: h('span', { class: 'rn-dated' }, robux(last.value), h('small', {}, wholeDay(last.date))),
        hint: t('lastSoldHint'),
      }
    : null;
}

function priceFact(item: Item): Fact {
  const price = priceOf(item);
  const before = lastPrice(item);
  if (price !== null) return { label: t('price'), value: price === 0 ? t('free') : robux(price) };
  return before === null
    ? { label: t('price'), value: t('offSale') }
    : { label: t('lastPrice'), value: before === 0 ? t('free') : robux(before) };
}

/** A small window with what is behind an item, without opening it. */
export const itemPeek: Run<'itemPeek'> = ({ api, signal }) =>
  peek(
    {
      find: itemAt,
      draw: async ({ id, type }, show) => {
        const item = await api.items.get(id, type, signal);
        const { collectibleItemId } = item;
        const limited = isLimited(item) || item.totalQuantity > 0;
        let market: Market | null = null;
        let average = 0;
        let prices: Point[] = [];
        const draw = () =>
          show([
            h('strong', {}, item.name),
            h(
              'p',
              {},
              [item.creatorName && t('by', item.creatorName), item.taxonomy[0]?.taxonomyName].filter(Boolean).join(' · '),
            ),
            item.description && h('p', { class: 'rn-peek-about' }, item.description),
            facts(
              priceFact(item),
              averageFact(item, average),
              lastSoldFact(prices),
              { label: t('favorites'), value: short(item.favoriteCount) },
              item.itemCreatedUtc === null ? null : { label: t('created'), value: ago(item.itemCreatedUtc) },
              item.bundledItems.length > 0
                ? { label: t('pieces'), value: full(item.bundledItems.filter((part) => part.type === 'Asset').length) }
                : null,
              ...saleFacts(item, market),
            ),
          ]);
        draw();
        // Only things with a limited number of copies, or that are off sale, have more to tell.
        if (!collectibleItemId || !(limited || item.isOffSale)) return;
        await Promise.all([
          api.items.market(collectibleItemId, signal).then(
            (found) => {
              market = found;
              draw();
            },
            () => undefined,
          ),
          isLimited(item) &&
            api.items.history(collectibleItemId, signal).then(
              (found) => {
                ({ average, prices } = found);
                draw();
              },
              () => undefined,
            ),
        ]);
      },
    },
    signal,
  );
