import type { Where } from '../../core/watch.ts';
import { type Panel, panel } from '../../ui/layout.ts';
import { stack } from '../../ui/stack.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

/** Where each panel stands above the chart of Roblox, whichever answer comes first. */
export const ITEM_PLACE = { facts: 1, owners: 2, bundles: 3, history: 4 } as const;

/** Puts a panel of an item page in its place, in one column that all of them share. */
export function itemPanel(place: Place, anchor: Element, name: keyof typeof ITEM_PLACE, root: HTMLElement): () => void {
  return stack(place, 'before', anchor, 'rn-item-panels', ITEM_PLACE[name], root);
}

/**
 * One panel for everything about who owns an item. Friends and everybody are
 * two features with a button each, and either can be on without the other.
 */
export function ownersPanel(place: Place, anchor: Element, title: string): Pick<Panel, 'body' | 'actions'> {
  const root =
    anchor.parentElement?.querySelector<HTMLElement>(':scope > .rn-item-panels > .rn-ownership') ??
    // As in stack(): an anchor that Roblox has drawn again since has nothing beside it.
    (anchor.isConnected ? null : document.querySelector<HTMLElement>('.rn-ownership')) ??
    panel(title, 'ownership').root;
  itemPanel(place, anchor, 'owners', root);
  return {
    body: root.querySelector('.rn-panel-body') as HTMLElement,
    actions: root.querySelector('.rn-panel-actions') as HTMLElement,
  };
}
