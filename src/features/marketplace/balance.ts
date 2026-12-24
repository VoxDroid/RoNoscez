import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import type { Run } from '../../core/runtime.ts';

/** The full balance in the header, where Roblox writes a rounded "1K+". */
export const exactRobux: Run<'exactRobux'> = ({ api, signal, each, place }) => {
  const userId = currentUser();
  if (!userId) return;
  each('#nav-robux-amount', async (rounded) => {
    const exact = h('span', { class: `${rounded.className} rn-balance` });
    const update = async () => {
      exact.textContent = full(await api.money.balance(userId, signal));
    };
    await update();
    rounded.classList.add('rn-replaced');
    signal.addEventListener('abort', () => rounded.classList.remove('rn-replaced'));
    place(exact, 'after', rounded);
    // Roblox changes its own number after a purchase, which is the moment to look again.
    const observer = new MutationObserver(() => {
      api.forget('https://economy.roblox.com/v1/users/');
      update().catch(() => undefined);
    });
    observer.observe(rounded, { childList: true, characterData: true, subtree: true });
    signal.addEventListener('abort', () => observer.disconnect());
  });
};
