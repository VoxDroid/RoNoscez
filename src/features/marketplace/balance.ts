import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import type { Run } from '../../core/runtime.ts';

const PAUSE = 500;

/** Roblox writes small numbers in full, and those need no help. */
export const isExact = (text: string) => /^\d[\d.,\s]*$/.test(text.trim());

/** The full balance in the header, where Roblox writes a rounded "1K+". */
export const exactRobux: Run<'exactRobux'> = async ({ api, signal, each, place, first }) => {
  // By then the header is there, which says on some pages who is signed in.
  await first('#nav-robux-amount');
  const userId = currentUser();
  if (!userId) return;
  let done = () => {};
  each('#nav-robux-amount', async (rounded) => {
    done();
    const exact = h('span', { class: `${rounded.className} rn-balance` });
    exact.classList.add('rn-replaced');
    let turn = 0;
    /** One of the two is on the screen, and never none. */
    const show = (ours: boolean) => {
      exact.classList.toggle('rn-replaced', !ours);
      rounded.classList.toggle('rn-replaced', ours);
    };
    const update = async () => {
      const mine = ++turn;
      if (isExact(rounded.textContent)) return show(false);
      // While Roblox is busy, its own rounded number is good enough.
      const balance = await api.money.balance(userId, signal).catch((error) => {
        if (error instanceof ApiError) return null;
        throw error;
      });
      if (mine !== turn || balance === null || signal.aborted) return;
      exact.textContent = full(balance);
      show(true);
    };
    const remove = place(exact, 'after', rounded);
    // Roblox may count up to a new number, which is many changes and one purchase.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        api.forget('https://economy.roblox.com/v1/users/');
        void update();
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
      rounded.classList.remove('rn-replaced');
    };
    signal.addEventListener('abort', done);
    await update();
  });
};
