import type { Purchase } from '../../api/money.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { day, full, percent } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { empty, facts, failure, panel } from '../../ui/layout.ts';
import { robux } from '../../ui/robux.ts';

export interface Share {
  name: string;
  amount: number;
  count: number;
}

export interface Summary {
  total: number;
  count: number;
  since: number | null;
  places: Share[];
  years: Share[];
}

function group(purchases: readonly Purchase[], nameOf: (purchase: Purchase) => string): Share[] {
  const found = new Map<string, Share>();
  for (const purchase of purchases) {
    const name = nameOf(purchase);
    const share = found.get(name) ?? { name, amount: 0, count: 0 };
    share.amount += Math.abs(purchase.currency.amount);
    share.count++;
    found.set(name, share);
  }
  return [...found.values()];
}

/** Adds up purchases by where the Robux went and by year. */
export function summarise(purchases: readonly Purchase[]): Summary {
  return {
    total: purchases.reduce((sum, purchase) => sum + Math.abs(purchase.currency.amount), 0),
    count: purchases.length,
    since: purchases.reduce<number | null>((first, { created }) => (first === null ? created : Math.min(first, created)), null),
    places: group(purchases, ({ details, agent }) => details.place?.name || agent?.name || t('unknown')).sort(
      (a, b) => b.amount - a.amount,
    ),
    years: group(purchases, ({ created }) => String(new Date(created).getFullYear())).sort(
      (a, b) => Number(b.name) - Number(a.name),
    ),
  };
}

/**
 * Adds up purchases, on request only: a long history takes many calls, and
 * Roblox limits how fast they may come.
 */
export const spending: Run<'spending'> = async ({ api, signal, place, first }) => {
  const anchor = await first('.user-transactions-container > .container-header');
  const userId = currentUser();
  if (!userId) return;
  const { root, body, actions } = panel(t('spending'), 'spending');
  const purchases: Purchase[] = [];
  let cursor: string | null = null;
  /** Pages that were read. Getting one of them again would never end. */
  const seen = new Set<string>();

  const bars = (title: string, shares: readonly Share[], total: number) =>
    h(
      'section',
      { class: 'rn-bars' },
      h('h3', {}, title),
      shares.map((share) =>
        h(
          'div',
          { class: 'rn-bar', title: plural('purchases', share.count) },
          h('span', {}, share.name),
          h('meter', { min: 0, max: total, value: share.amount, 'aria-hidden': 'true' }),
          robux(share.amount),
          h('small', {}, percent(share.amount / total)),
        ),
      ),
    );

  const draw = () => {
    const { total, count, since, places, years } = summarise(purchases);
    if (since === null || total === 0) return empty(t('noPurchases'), 'coin');
    return [
      facts(
        { label: t('spent'), value: robux(total) },
        { label: t('purchasesLabel'), value: full(count) },
        { label: t('since'), value: day(since) },
      ),
      h('div', { class: 'rn-columns' }, bars(t('whereItWent'), places.slice(0, 10), total), bars(t('byYear'), years, total)),
    ];
  };

  const status = h('p', { class: 'rn-note', role: 'status' });
  const results = h('div');
  const read = async () => {
    const mine = new AbortController();
    const scope = AbortSignal.any([signal, mine.signal]);
    control(t('pause'), () => mine.abort());
    body.querySelector('[role=alert]')?.remove();
    try {
      do {
        const page = await api.money.purchases(userId, cursor, scope);
        purchases.push(...page.data);
        if (page.next && seen.has(page.next)) throw new ApiError('shape', location.href);
        cursor = page.next;
        if (cursor) seen.add(cursor);
        status.textContent = plural('readSoFar', purchases.length);
        // The status stays where it is, or a screen reader would not notice that it changed.
        if (!status.isConnected) fill(body, status, results);
        fill(results, draw());
      } while (cursor);
      status.remove();
      actions.replaceChildren();
    } catch (error) {
      if (signal.aborted) return;
      control(t('continue'), () => void read());
      if (error instanceof ApiError) body.prepend(failure(error));
    }
  };
  const control = (label: string, onClick: () => void) => fill(actions, button({ label, size: 'small', onClick }));

  fill(body, h('p', { class: 'rn-note' }, t('spendingAbout')));
  control(t('addUp'), () => void read());
  place(root, 'after', anchor);
};
