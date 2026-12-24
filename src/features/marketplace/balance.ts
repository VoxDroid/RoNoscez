import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import type { Run } from '../../core/runtime.ts';

/** The full balance in the header, where Roblox writes a rounded "1K+". */
export const exactRobux: Run<'exactRobux'> = ({ api, signal, each, place }) => {
  const userId = currentUser();
  if (!userId) return;
  let done = () => {};
  each('#nav-robux-amount', async (rounded) => {
    done();
    const exact = h('span', { class: `${rounded.className} rn-balance` });
    let turn = 0;
    const update = async () => {
      const mine = ++turn;
      const balance = await api.money.balance(userId, signal);
      if (mine === turn) exact.textContent = full(balance);
    };
    await update();
    rounded.classList.add('rn-replaced');
    signal.addEventListener('abort', () => rounded.classList.remove('rn-replaced'));
    const remove = place(exact, 'after', rounded);
    // Roblox changes its own number after a purchase, which is the moment to look again.
    const observer = new MutationObserver(() => {
      api.forget('https://economy.roblox.com/v1/users/');
      update().catch(() => undefined);
    });
    observer.observe(rounded, { childList: true, characterData: true, subtree: true });
    done = () => {
      observer.disconnect();
      remove();
    };
    signal.addEventListener('abort', done);
  });
};
