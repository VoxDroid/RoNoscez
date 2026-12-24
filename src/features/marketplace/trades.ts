import { fill, h } from '../../core/dom.ts';
import { full, percent } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { eye } from '../../ui/eye.ts';

const OFFER = '.trade-list-detail-offer, .trade-request-window-offer';
/** The part of all Robux in a trade that Roblox keeps. */
const FEE = 0.3;

/** A whole number as Roblox writes it in any language, or null when it is not one. */
function amount(element: Element | undefined): number | null {
  const text = element?.textContent?.trim() ?? '';
  return /^\d[\d.,\s]*$/.test(text) ? Number(text.replace(/\D/g, '')) : null;
}

/** What arrives of Robux that somebody gives. */
export const afterFee = (robux: number) => robux - Math.ceil(FEE * robux);

export interface Worth {
  /** What it costs the one who gives it. */
  given: number;
  /** What arrives. Roblox keeps a part of the Robux, but its total counts all of them. */
  received: number;
}

/** What an offer is worth, or null when the numbers on the page do not add up. */
export function worthOf(offer: Element): Worth | null {
  const lines = [...offer.querySelectorAll('.robux-line-value')];
  const last = lines.findIndex((line) => line.classList.contains('text-robux-lg'));
  const given = amount(lines[last]);
  if (given === null) return null;
  // Above the total is what is left of the Robux, if there are any.
  if (last === 0) return { given, received: given };
  const left = amount(lines[last - 1]);
  const items = [...offer.querySelectorAll('.text-robux-tile, .text-robux')].reduce((sum, item) => sum + (amount(item) ?? 0), 0);
  const robux = given - items;
  return left === afterFee(robux) ? { given, received: items + left } : null;
}

/** Who gets more out of a trade, in one line above both offers. */
export const tradeBalance: Run<'tradeBalance'> = ({ signal, each, place }) => {
  const known = new WeakSet<Element>();
  each(OFFER, (offer) => {
    const both = offer.parentElement as HTMLElement;
    if (known.has(both)) return;
    known.add(both);
    const line = h('div', { class: 'rn rn-trade', role: 'status', title: t('tradeHint') });
    let shown = '';
    const draw = () => {
      // What you give comes first, what you get second.
      const [mine, theirs] = [...both.querySelectorAll(OFFER)].map(worthOf);
      const now = JSON.stringify([mine, theirs]);
      // Our own line is in here too, and drawing it is a change like any other.
      if (now === shown) return;
      shown = now;
      line.hidden = !mine || !theirs;
      if (!mine || !theirs) return;
      const { given } = mine;
      const gain = theirs.received - given;
      const share = given > 0 && gain !== 0 ? ` (${percent(Math.abs(gain) / given, 1)})` : '';
      fill(
        line,
        eye(gain > 0 ? 2 : gain === 0 ? 1 : 0, 32),
        h(
          'div',
          {},
          h(
            'strong',
            { class: gain > 0 ? 'rn-good' : gain < 0 && 'rn-bad' },
            gain > 0 ? t('tradeMore', full(gain)) : gain < 0 ? t('tradeLess', full(-gain)) : t('tradeEven'),
            share,
          ),
          theirs.received < theirs.given && h('p', { class: 'rn-note' }, t('tradeFee', full(theirs.given - theirs.received))),
        ),
      );
    };
    draw();
    place(line, 'prepend', both);
    const observer = new MutationObserver(draw);
    observer.observe(both, { childList: true, characterData: true, subtree: true });
    signal.addEventListener('abort', () => observer.disconnect());
  });
};
