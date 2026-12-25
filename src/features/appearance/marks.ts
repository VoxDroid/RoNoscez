import type { FeatureId, OptionsOf } from '../../catalog.ts';
import { markRoot } from '../../core/root.ts';
import type { Context, Run } from '../../core/runtime.ts';

/**
 * Turns the switched-on options into a word list on <html>, such as
 * data-rn-declutter="download footer". The style sheet does the rest.
 */
function mark<I extends FeatureId>(attribute: string): (context: Context<I>) => void {
  return ({ options, signal }) => {
    const on = Object.entries(options as OptionsOf<I> & Record<string, unknown>).filter(([, value]) => value === true);
    markRoot(attribute, () => on.map(([name]) => name).join(' '), signal);
  };
}

export const declutter: Run<'declutter'> = mark('data-rn-declutter');
export const streamerMode: Run<'streamerMode'> = mark('data-rn-streamer');
export const motion: Run<'motion'> = mark('data-rn-motion');

/** Going from page to page only fades when that is on. The style sheet asks for it always, because it has no way not to. */
export function standStill(signal: AbortSignal): void {
  addEventListener(
    'pageswap',
    (event) => {
      if (!document.documentElement.matches('[data-rn-motion~="pages"]')) event.viewTransition?.skipTransition();
    },
    { signal },
  );
}
