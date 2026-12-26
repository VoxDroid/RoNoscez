import { h } from '../core/dom.ts';
import type { Where } from '../core/watch.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

/**
 * Puts something in a column that several features share. Its place in there is
 * its number, so it is the same whichever answer of Roblox comes first.
 */
export function stack(place: Place, where: Where, anchor: Element, name: string, order: number, root: HTMLElement): () => void {
  const column = anchor.parentElement?.querySelector(`:scope > .${name}`) ?? h('div', { class: `rn rn-stack ${name}` });
  root.style.order = String(order);
  // Where it goes back to, when somebody arranged the page and wants the original order again.
  root.style.setProperty('--rn-place', String(order));
  place(column, where, anchor);
  return place(root, 'append', column);
}
