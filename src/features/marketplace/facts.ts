import type { Api } from '../../api/index.ts';
import { isLimited, lastOnSale, lastPrice, type Market, type Point, priceOf } from '../../api/items.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Page } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { facts, loadInto, panel } from '../../ui/layout.ts';
import { robux } from '../../ui/robux.ts';
import { copyable } from '../experiences/facts.ts';
import { itemPanel } from './panels.ts';
import { averageFact, lastSoldFact, saleFacts } from './peek.ts';

export type ItemPage = Extract<Page, { kind: 'item' }>;

/** The box of Roblox with its price chart, your copies and the resellers. It is there, but empty, for items without them. */
export const ITEM_ANCHOR = '#asset-resale-data-container';

/** Where Roblox writes the price, or that there is none. */
const PRICE_ROW = '.price-row-container .price-container-text';

/** Pages of a hundred things, the newest first. Whoever has more of a kind does without the date of an old one. */
const FAR = 5;

/** Since when somebody has something. Roblox only says so in the list of everything of that kind. */
async function ownedSince(api: Api, me: number, id: number, kind: number, signal: AbortSignal): Promise<number | null> {
  const { data } = await api.users.inventory(me, { id: kind, type: 'Asset' }, FAR, signal);
  return data.find((entry) => entry.assetId === id)?.created ?? null;
}

export const itemFacts: Run<'itemFacts'> = async ({ api, page, signal, place, first }) => {
  const { id, type } = page as ItemPage;
  const anchor = await first(ITEM_ANCHOR);
  const { root, body } = panel(t('itemDetails'), 'item-facts');
  itemPanel(place, anchor, 'facts', root);
  await loadInto({
    into: body,
    signal,
    load: () => api.items.get(id, type, signal),
    show: (item) => {
      const all = h('div');
      const { collectibleItemId: code } = item;
      let updated: number | null = null;
      let since: number | null = null;
      let market: Market | null = null;
      let average = 0;
      let prices: Point[] = [];
      /** Under Roblox's own words that something is not for sale. */
      const line = h('p', { class: 'rn rn-last-sale' });
      const made = item.itemCreatedUtc;
      const days = made === null ? 0 : (Date.now() - made) / 86_400_000;
      const before = lastPrice(item);
      const price = before === null ? null : before === 0 ? t('free') : robux(before);
      const draw = () => {
        const last = lastOnSale(item, market);
        // With copies of other people for sale, Roblox shows their price there.
        const said = line.isConnected && priceOf(item) === null;
        fill(
          line,
          said && last !== null && [t('lastOnSale'), ' ', h('time', { title: ago(last) }, day(last))],
          said && last === null && price !== null && t('lastPrice'),
          said && price !== null && [last === null ? ' ' : ' · ', price],
        );
        fill(
          all,
          facts(
            // As long as new copies are left, Roblox says this itself.
            isLimited(item) && item.price && item.unitsAvailableForConsumption <= 0
              ? { label: t('originalPrice'), value: robux(item.price) }
              : null,
            price === null || said ? null : { label: t('lastPrice'), value: price },
            averageFact(item, average),
            lastSoldFact(prices),
            ...saleFacts(item, market, true, said),
            since === null ? null : { label: t('yoursSince'), value: ago(since), hint: moment(since) },
            updated === null ? null : { label: t('updated'), value: ago(updated), hint: moment(updated) },
            {
              label: t('favorites'),
              value: full(item.favoriteCount),
              hint: days >= 1 ? t('eachDay', full(Math.round(item.favoriteCount / days))) : undefined,
            },
            item.bundledItems.length > 0
              ? { label: t('pieces'), value: full(item.bundledItems.filter((part) => part.type === 'Asset').length) }
              : null,
            item.isRecolorable ? { label: t('recolorable'), value: t('yes') } : null,
            { label: t('itemId'), value: copyable(id) },
            item.productId === null ? null : { label: t('productId'), value: copyable(item.productId) },
          ),
        );
      };
      /** The rest is worth less than waiting for it, or failing over it. */
      const add = <T>(asked: Promise<T>, take: (value: T) => void) =>
        void asked.then(
          (value) => {
            take(value);
            draw();
          },
          () => undefined,
        );
      draw();
      const me = currentUser();
      if (me && item.owned && item.assetType) add(ownedSince(api, me, id, item.assetType, signal), (value) => (since = value));
      if (type === 'Asset') add(api.items.updated(id, signal), (value) => (updated = value));
      if (code) add(api.items.market(code, signal), (value) => (market = value));
      if (code && isLimited(item)) add(api.items.history(code, signal), (value) => ({ average, prices } = value));
      if (item.isOffSale) add(first(PRICE_ROW), (row) => place(line, 'append', row));
      return all;
    },
  });
};
