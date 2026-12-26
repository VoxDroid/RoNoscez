import { h } from '../../core/dom.ts';
import type { Where } from '../../core/watch.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

/**
 * The row under the heading of the Trades page. The search and the button for
 * all trades are two features, and both stand in it, so that they share a line.
 */
export function tradeBar(place: Place, heading: Element, child: HTMLElement, where: 'prepend' | 'append'): void {
  const row = heading.parentElement?.querySelector(':scope > .rn-trades-bar') ?? h('div', { class: 'rn rn-trades-bar' });
  place(row, 'after', heading);
  place(child, where, row);
}
