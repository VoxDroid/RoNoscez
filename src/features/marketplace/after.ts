import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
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
export const balanceAfter: Run<'balanceAfter'> = ({ api, watcher, signal, each }) => {
  each('#rbx-unified-purchase-heading', async (heading) => {
    const dialog = heading.closest('[role=dialog]');
    const me = currentUser();
    if (!dialog || !me) return;
    // A number from a minute ago can be wrong by a purchase.
    api.forget('https://economy.roblox.com/v1/users/');
    const balance = await api.money.balance(me, signal).catch(() => null);
    if (balance === null || signal.aborted) return;
    const amount = h('span');
    const line = h('p', { class: 'rn rn-balance-after' }, t('balanceAfter'), ' ', amount);
    let shown: number | undefined;
    /** Roblox can change the price while the window is open, for example for an offer that is ticked. */
    const draw = () => {
      const details = dialog.querySelector('.unified-modal-thumbnail-container')?.nextElementSibling;
      const price = details && priceIn(details);
      // With too few, Roblox offers to buy more, and there is no rest. A wrong one is worse than none.
      if (!price || price > balance) return line.remove();
      if (balance - price !== shown) {
        shown = balance - price;
        fill(amount, robux(shown));
      }
      if (line.parentElement !== details) details.append(line);
    };
    draw();
    const observer = new MutationObserver(draw);
    observer.observe(dialog, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style'],
    });
    const end = () => {
      observer.disconnect();
      line.remove();
    };
    signal.addEventListener('abort', end);
    watcher.leaving(dialog, signal, () => {
      signal.removeEventListener('abort', end);
      end();
    });
  });
};
