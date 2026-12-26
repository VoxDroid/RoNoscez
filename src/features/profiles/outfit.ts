import type { Api } from '../../api/index.ts';
import { type Item, priceOf } from '../../api/items.ts';
import { type Child, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { worth } from '../../core/worth.ts';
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

const worthOf = (items: readonly Item[]) => outfitCost(items).total;

/** Items by the kind that Roblox names, the dearest kind and the dearest item first. Without a name they come last. */
export function byKind(items: readonly Item[]): [kind: string, items: Item[]][] {
  const kinds = Map.groupBy(items, (item) => item.taxonomy[0]?.taxonomyName ?? '');
  return [...kinds]
    .map(([kind, list]): [string, Item[]] => [kind, list.sort((a, b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1))])
    .sort(([a, one], [b, other]) => Number(!a) - Number(!b) || worthOf(other) - worthOf(one));
}

/** What a set of items costs together, and each of them, by kind. */
export function priceList(api: Pick<Api, 'thumbnails'>, items: readonly Item[]): Child {
  const { total, unavailable } = outfitCost(items);
  return [
    facts(
      { label: t('outfitTotal'), value: unavailable < items.length ? robux(total) : t('offSale') },
      { label: t('itemsWorn'), value: full(items.length) },
      { label: t('offSale'), value: full(unavailable) },
    ),
    byKind(items).map(([kind, list]) => [
      kind && h('h3', {}, kind),
      moreList(
        list,
        (item) => {
          const price = priceOf(item);
          return h(
            'article',
            { class: 'rn-row' },
            picture(api.thumbnails.get('Asset', item.id)),
            h('div', { class: 'rn-row-text' }, h('a', { href: `/catalog/${item.id}/item`, title: item.name }, item.name)),
            price === null ? pill(t('offSale')) : price === 0 ? pill(t('free')) : robux(price),
          );
        },
        20,
        'rn-rows',
      ),
    ]),
  ];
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
  const show = () => openDialog(t('outfit'), priceList(api, items), signal);
  const open = button({
    label: total > 0 ? t('outfitCosts', full(total)) : t(forSale ? 'outfitFree' : 'outfitOffSale'),
    icon: 'coin',
    kind: 'quiet',
    size: 'small',
    onClick: show,
  });
  const counted =
    unavailable > 0
      ? t('outfitHintSome', full(items.length - unavailable), full(items.length))
      : plural('outfitHint', items.length);
  // Written again when it is about to be read: what Robux cost can arrive later, or be changed.
  const hint = () => {
    const cost = worth(total);
    open.title = cost ? `${counted}\n≈ ${cost}` : counted;
  };
  open.addEventListener('pointerenter', hint);
  open.addEventListener('focus', hint);
  hint();
  place(h('div', { class: 'rn rn-outfit-price' }, open), 'after', heading);
};
