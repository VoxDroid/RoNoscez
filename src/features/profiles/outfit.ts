import { type Item, priceOf } from '../../api/items.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { facts, moreList, pill } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { robux } from '../../ui/robux.ts';

export function outfitCost(items: readonly Item[]): { total: number; unavailable: number } {
  let total = 0;
  let unavailable = 0;
  for (const item of items) {
    const price = priceOf(item);
    if (price === null) unavailable++;
    else total += price;
  }
  return { total, unavailable };
}

/** What it would cost today to buy everything that somebody is wearing. */
export const outfitValue: Run<'outfitValue'> = async ({ api, page, signal, place, first }) => {
  const heading = await first('.profile-currently-wearing h2');
  const worn = await api.users.wearing((page as { id: number }).id, signal);
  const items = await api.items.many(
    worn.map(({ id }) => ({ id, type: 'Asset' as const })),
    signal,
  );
  if (items.length === 0) return;
  const { total, unavailable } = outfitCost(items);
  const forSale = unavailable < items.length;
  const dearestFirst = [...items].sort((a, b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1));

  const show = () =>
    openDialog(
      t('outfit'),
      [
        facts(
          { label: t('outfitTotal'), value: forSale ? robux(total) : t('offSale') },
          { label: t('itemsWorn'), value: full(items.length) },
          { label: t('notForSale'), value: full(unavailable) },
        ),
        moreList(
          dearestFirst,
          (item) => {
            const price = priceOf(item);
            return h(
              'article',
              { class: 'rn-row' },
              picture(api.thumbnails.get('Asset', item.id)),
              h('div', { class: 'rn-row-text' }, h('a', { href: `/catalog/${item.id}/item` }, item.name)),
              price === null ? pill(t('offSale')) : price === 0 ? pill(t('free')) : robux(price),
            );
          },
          20,
          'rn-rows',
        ),
      ],
      signal,
    );
  const open = button({
    label: total > 0 ? t('outfitCosts', full(total)) : t(forSale ? 'free' : 'offSale'),
    icon: 'coin',
    kind: 'quiet',
    size: 'small',
    onClick: show,
  });
  open.title =
    unavailable > 0
      ? t('outfitHintSome', full(items.length - unavailable), full(items.length))
      : plural('outfitHint', items.length);
  place(h('div', { class: 'rn' }, open), 'after', heading);
};
