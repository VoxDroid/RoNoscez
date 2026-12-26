import { h } from '../core/dom.ts';
import type { Where } from '../core/watch.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

/**
 * Puts a part into a box that several features share, before the first one with a later number, so that the Tab key and
 * screen readers go through them as they are seen. What is there already stays where it is, and keeps the focus.
 */
export function inOrder(place: Place, box: Element, part: HTMLElement, number: (part: HTMLElement) => number): () => void {
  const there = part.parentElement === box;
  const remove = place(part, 'append', box);
  if (!there && part.parentElement === box)
    ([...box.children] as HTMLElement[]).find((other) => number(other) > number(part))?.before(part);
  return remove;
}

/**
 * Puts something in a column that several features share. Its place in there is
 * its number, so it is the same whichever answer of Roblox comes first.
 */
export function stack(place: Place, where: Where, anchor: Element, name: string, order: number, root: HTMLElement): () => void {
  // An anchor that Roblox has drawn again since has no column any more: the one there is has moved to the new one.
  const column =
    anchor.parentElement?.querySelector(`:scope > .${name}`) ??
    (anchor.isConnected ? null : document.querySelector(`.${name}`)) ??
    h('div', { class: `rn rn-stack ${name}` });
  root.style.order = String(order);
  // Where it goes back to, when somebody arranged the page and wants the original order again.
  root.style.setProperty('--rn-place', String(order));
  place(column, where, anchor);
  return inOrder(place, column, root, (part) => Number(part.style.getPropertyValue('--rn-place')));
}
