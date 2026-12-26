import { h } from '../core/dom.ts';
import type { Where } from '../core/watch.ts';
import { inOrder } from './stack.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

/**
 * Where each thing stands in the row. The answers of Roblox come in any order,
 * and these places never change. Facts are up to 19, buttons from 21 on. What
 * says nothing about its place, such as the last time online, comes first.
 */
export const PLACE = {
  followsYou: 1,
  friendsSince: 2,
  joined: 3,
  privateInventory: 4,
  members: 5,
  created: 6,
  playing: 7,
  id: 8,
  label: 9,
  collectibles: 21,
  mutual: 22,
  shared: 23,
  outfits: 24,
  visits: 25,
  friendsInside: 26,
  member: 27,
  ranks: 28,
  favorite: 39,
  notes: 40,
} as const;

/** Gives something its place in the row. */
export function at<E extends HTMLElement>(place: keyof typeof PLACE, element: E): E {
  element.style.order = String(PLACE[place]);
  return element;
}

/**
 * One row under a heading, shared by all features that have something small to
 * say there. Every feature puts the same row in place, so it stays for as long
 * as one of them is on.
 */
export function shelf(place: Place, header: Element, ...children: (HTMLElement | HTMLElement[] | false)[]): void {
  // A header that Roblox has drawn again since has no row any more: the one there is has moved to the new one.
  const row =
    header.querySelector(':scope > .rn-shelf') ??
    (header.isConnected ? null : document.querySelector('.rn-shelf')) ??
    h('div', { class: 'rn rn-pills rn-shelf' });
  place(row, 'end', header);
  // Each one on its own, because the browser moves a wrapper as a whole when the Tab key follows the places.
  for (const child of children.flat()) if (child) inOrder(place, row, child, (part) => Number(part.style.order));
}
