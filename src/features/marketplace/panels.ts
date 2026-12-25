import { h } from '../../core/dom.ts';
import type { Where } from '../../core/watch.ts';
import { type Panel, panel } from '../../ui/layout.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

/** Where each panel stands above the chart of Roblox, whichever answer comes first. */
export const ITEM_PLACE = { facts: 1, owners: 2, bundles: 3 } as const;

/** Puts a panel of an item page in its place, in one column that all of them share. */
export function itemPanel(place: Place, anchor: Element, name: keyof typeof ITEM_PLACE, root: HTMLElement): void {
  const column = anchor.parentElement?.querySelector(':scope > .rn-item-panels') ?? h('div', { class: 'rn rn-item-panels' });
  root.style.order = String(ITEM_PLACE[name]);
  place(column, 'before', anchor);
  place(root, 'append', column);
}

/**
 * One panel for everything about who owns an item. Friends and everybody are
 * two features with a button each, and either can be on without the other.
 */
export function ownersPanel(place: Place, anchor: Element, title: string): Pick<Panel, 'body' | 'actions'> {
  const root =
    anchor.parentElement?.querySelector<HTMLElement>(':scope > .rn-item-panels > .rn-ownership') ??
    panel(title, 'ownership').root;
  itemPanel(place, anchor, 'owners', root);
  return {
    body: root.querySelector('.rn-panel-body') as HTMLElement,
    actions: root.querySelector('.rn-panel-actions') as HTMLElement,
  };
}
