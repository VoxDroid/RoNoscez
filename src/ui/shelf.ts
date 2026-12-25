import { type Child, h } from '../core/dom.ts';
import type { Where } from '../core/watch.ts';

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
export function shelf(place: Place, header: Element, ...children: Child[]): HTMLElement {
  const row = header.querySelector(':scope > .rn-shelf') ?? h('div', { class: 'rn rn-pills rn-shelf' });
  const group = h('div', { class: 'rn-group' }, children);
  place(row, 'append', header);
  place(group, 'append', row);
  return group;
}
