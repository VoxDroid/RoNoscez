import { isLimited, lastPrice, type Market } from '../../api/items.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, full, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Page } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { facts, loadInto, panel } from '../../ui/layout.ts';
import { robux } from '../../ui/robux.ts';
import { copyable } from '../experiences/facts.ts';
import { itemPanel } from './panels.ts';
import { averageFact, saleFacts } from './peek.ts';

export type ItemPage = Extract<Page, { kind: 'item' }>;

/** Where Roblox puts its own price chart. It is there, but empty, for items without one. */
export const ITEM_ANCHOR = '#asset-resale-data-container';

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
      let market: Market | null = null;
      let average = 0;
      const made = item.itemCreatedUtc;
      const days = made === null ? 0 : (Date.now() - made) / 86_400_000;
      const before = lastPrice(item);
      const draw = () =>
        fill(
          all,
          facts(
            // As long as new copies are left, Roblox says this itself.
            isLimited(item) && item.price && item.unitsAvailableForConsumption <= 0
              ? { label: t('originalPrice'), value: robux(item.price) }
              : null,
            before === null ? null : { label: t('lastPrice'), value: before === 0 ? t('free') : robux(before) },
            averageFact(item, average),
            ...saleFacts(item, market, true),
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
      if (type === 'Asset') add(api.items.updated(id, signal), (value) => (updated = value));
      if (code) add(api.items.market(code, signal), (value) => (market = value));
      if (code && isLimited(item)) add(api.items.history(code, signal), (value) => (average = value.average));
      return all;
    },
  });
};
