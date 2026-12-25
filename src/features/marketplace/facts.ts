import { isLimited, lastPrice } from '../../api/items.ts';
import { ago, day, full, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Page } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { facts, loadInto, panel } from '../../ui/layout.ts';
import { robux } from '../../ui/robux.ts';
import { copyable } from '../experiences/facts.ts';
import { itemPanel } from './panels.ts';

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
    load: () =>
      Promise.all([api.items.get(id, type, signal), type === 'Asset' ? api.items.updated(id, signal).catch(() => null) : null]),
    show: ([item, updated]) => {
      const left = item.unitsAvailableForConsumption;
      const before = lastPrice(item);
      return facts(
        isLimited(item) && item.price ? { label: t('originalPrice'), value: robux(item.price) } : null,
        before === null ? null : { label: t('lastPrice'), value: before === 0 ? t('free') : robux(before) },
        item.itemCreatedUtc === null
          ? null
          : {
              label: t('created'),
              value: day(item.itemCreatedUtc),
              hint: `${moment(item.itemCreatedUtc)} (${ago(item.itemCreatedUtc)})`,
            },
        updated === null ? null : { label: t('updated'), value: ago(updated), hint: moment(updated) },
        item.totalQuantity > 0
          ? { label: t('copies'), value: full(item.totalQuantity), hint: left > 0 ? t('copiesLeft', full(left)) : undefined }
          : null,
        { label: t('favorites'), value: full(item.favoriteCount) },
        { label: t('itemId'), value: copyable(id) },
      );
    },
  });
};
