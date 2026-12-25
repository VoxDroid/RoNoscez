import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { robux } from '../../ui/robux.ts';
import { isExact } from './balance.ts';

/** The price in the window: the first amount that is not crossed out. */
export function priceIn(details: Element): number | null {
  for (const sign of details.querySelectorAll('.icon-regular-robux, .icon-robux-16x16')) {
    const amount = sign.nextElementSibling;
    const line = sign.closest<HTMLElement>('[style*="line-through"], s, del');
    if (!amount || line) continue;
    return isExact(amount.textContent) ? Number(amount.textContent.replace(/\D/g, '')) : null;
  }
  return null;
}

/** What is left of your Robux, in the window in which you buy something. */
export const balanceAfter: Run<'balanceAfter'> = ({ api, signal, each, place }) => {
  each('#rbx-unified-purchase-heading', async (heading) => {
    const details = heading.closest('[role=dialog]')?.querySelector('.unified-modal-thumbnail-container')?.nextElementSibling;
    const price = details && priceIn(details);
    const me = currentUser();
    if (!details || !price || !me) return;
    // A number from a minute ago can be wrong by a purchase.
    api.forget('https://economy.roblox.com/v1/users/');
    const balance = await api.money.balance(me, signal).catch(() => null);
    // With too few, Roblox offers to buy more, and there is no rest.
    if (balance === null || balance < price || signal.aborted) return;
    place(h('p', { class: 'rn rn-balance-after' }, t('balanceAfter'), ' ', robux(balance - price)), 'append', details);
  });
};
