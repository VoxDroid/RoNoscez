import type { FeatureId, OptionsOf } from '../../catalog.ts';
import type { Context, Run } from '../../core/runtime.ts';

/**
 * Turns the switched-on options into a word list on <html>, such as
 * data-rn-declutter="download footer". The style sheet does the rest.
 */
function mark<I extends FeatureId>(attribute: string): (context: Context<I>) => void {
  return ({ options, signal }) => {
    const on = Object.entries(options as OptionsOf<I> & Record<string, unknown>).filter(([, value]) => value === true);
    document.documentElement.setAttribute(attribute, on.map(([name]) => name).join(' '));
    signal.addEventListener('abort', () => document.documentElement.removeAttribute(attribute));
  };
}

export const declutter: Run<'declutter'> = mark('data-rn-declutter');
export const streamerMode: Run<'streamerMode'> = mark('data-rn-streamer');
export const motion: Run<'motion'> = mark('data-rn-motion');
