import { type Child, h } from '../core/dom.ts';
import type { Where } from '../core/watch.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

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
