import { currentUser } from '../../api/users.ts';
import type { FeatureId, OptionsOf } from '../../catalog.ts';
import { markRoot } from '../../core/root.ts';
import type { Context, Run } from '../../core/runtime.ts';

/**
 * Turns the switched-on options into a word list on <html>, such as
 * data-rn-declutter="download counts". The style sheet does the rest.
 */
function mark<I extends FeatureId>(attribute: string): (context: Context<I>) => void {
  return ({ options, signal }) => {
    const on = Object.entries(options as OptionsOf<I> & Record<string, unknown>).filter(([, value]) => value === true);
    markRoot(attribute, () => on.map(([name]) => name).join(' '), signal);
  };
}

export const declutter: Run<'declutter'> = mark('data-rn-declutter');
const cover = mark<'streamerMode'>('data-rn-streamer');
export const streamerMode: Run<'streamerMode'> = (context) => {
  cover(context);
  // Whoever has used it once finds its switch behind the gear from then on. Nobody asked to save that.
  return context.vault.streamed.set(true).catch(() => undefined);
};
export const motion: Run<'motion'> = mark('data-rn-motion');

const shown = (selector: string) => (document.querySelector<HTMLElement>(selector)?.offsetHeight ?? 0) > 0;
/**
 * Whether what is around every page is there again. A new page gets the header
 * in pieces, from left to right, and then the menu, which only people have who
 * are signed in.
 */
const framed = () => shown('#header .navbar-right li') && (currentUser() === null || shown('.left-nav a'));
/** How long the fade takes, after which the old header only has to wait for the new one. */
export const FADE = 220;
const LOOK = 30;

/**
 * Going from page to page. The style sheet always asks for a fade, because it
 * has no way not to, so it is called off here when it is not wanted. And on the
 * new page it ends once Roblox's header is in its place, under the picture of
 * the old one.
 */
export function betweenPages(signal: AbortSignal): void {
  addEventListener(
    'pageswap',
    ({ viewTransition }) => {
      if (!document.documentElement.matches('[data-rn-motion~="pages"]')) viewTransition?.skipTransition();
    },
    { signal },
  );
  addEventListener(
    'pagereveal',
    ({ viewTransition }) => {
      if (!viewTransition) return;
      const start = performance.now();
      let over = false;
      const look = () => {
        if (over || signal.aborted) return;
        // One more moment, so that it is painted before the old one goes.
        if (framed() && performance.now() - start >= FADE) requestAnimationFrame(() => viewTransition.skipTransition());
        else setTimeout(look, LOOK);
      };
      // Until then the browser lets no press through to the page. One on a link still has to work.
      const pressed = new AbortController();
      addEventListener(
        'click',
        ({ target, clientX, clientY, ctrlKey, metaKey, shiftKey, isTrusted }) => {
          // A press that was held back arrives at <html>. One that reached its element needs no help.
          if (!isTrusted || target !== document.documentElement) return;
          pressed.abort();
          viewTransition.skipTransition();
          // One that asks for a new tab cannot be passed on as that, so it is left to be done again.
          if (ctrlKey || metaKey || shiftKey) return;
          requestAnimationFrame(() => document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('a[href]')?.click());
        },
        { signal: AbortSignal.any([signal, pressed.signal]), capture: true },
      );
      const end = () => {
        over = true;
        pressed.abort();
      };
      viewTransition.finished.then(end, end);
      look();
    },
    { signal },
  );
}
