import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import type { Run } from '../../core/runtime.ts';

const PAUSE = 500;

/** The full balance in the header, where Roblox writes a rounded "1K+". */
export const exactRobux: Run<'exactRobux'> = async ({ api, signal, each, place, first }) => {
  await first('body');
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
    // Roblox may count up to a new number, which is many changes and one purchase.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        api.forget('https://economy.roblox.com/v1/users/');
        update().catch(() => undefined);
      }, PAUSE);
    };
    // Roblox changes its own number after a purchase, but a rounded number can stay the
    // same. So look again when somebody comes back to the tab or points at the balance.
    const observer = new MutationObserver(again);
    observer.observe(rounded, { childList: true, characterData: true, subtree: true });
    exact.addEventListener('pointerenter', again);
    const back = () => document.visibilityState === 'visible' && again();
    document.addEventListener('visibilitychange', back);
    done = () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', back);
      remove();
    };
    signal.addEventListener('abort', done);
  });
};
