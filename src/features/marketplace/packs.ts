import { PACKS, packsOf } from '../../api/money.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { inCurrency } from '../../core/worth.ts';

const PACK = '[data-product-id]';

/** On the page that sells Robux: what a thousand of them cost in each pack, and which pack has them for the least. */
export const robuxPacks: Run<'robuxPacks'> = async ({ each, place, first }) => {
  const holder = await first(`[${PACKS}]`);
  const packs = new Map(packsOf(holder.getAttribute(PACKS) as string).map((pack) => [pack.id, pack]));
  const each1000 = ({ amount, robux }: { amount: number; robux: number }) => (amount / robux) * 1000;
  const least = Math.min(...[...packs.values()].map(each1000));
  each(`${PACK}:has(.robux-price-tag)`, (row) => {
    const pack = packs.get(row.getAttribute('data-product-id') as string);
    const room = row.querySelector('.robux-amount-item');
    if (!pack || !room) return;
    const cost = each1000(pack);
    const best = packs.size > 1 && cost === least;
    const text = t('eachThousand', inCurrency(pack.code, 0)(cost), full(1000));
    place(
      h('span', { class: `rn rn-per-thousand${best ? ' rn-best' : ''}` }, best ? `${text} · ${t('leastOfAll')}` : text),
      'append',
      room,
    );
  });
};
