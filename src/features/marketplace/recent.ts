import { priceOf } from '../../api/items.ts';
import { fill, focusAfter, h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { promote } from '../../core/vault.ts';
import { button } from '../../ui/controls.ts';
import { panel } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { robux } from '../../ui/robux.ts';
import { stack } from '../../ui/stack.ts';
import type { ItemPage } from './facts.ts';

const KEPT = 24;
type Entry = { id: number; type: 'Asset' | 'Bundle'; name: string; at: number };

const same = (a: { id: number; type: string }) => (b: { id: number; type: string }) => a.id === b.id && a.type === b.type;

/** A row with the items that were looked at last, kept in this browser. */
export const recentItems: Run<'recentItems'> = async ({ api, vault, page, signal, place, first }) => {
  const before = await vault.items.get();
  const visiting = page.kind === 'item' ? (page as ItemPage) : null;
  if (visiting) {
    // The row with the other items does not depend on this one.
    const item = await api.items.get(visiting.id, visiting.type, signal).catch(() => null);
    const entry = item && { id: visiting.id, type: visiting.type, name: item.name, at: Date.now() };
    // The row does not depend on it, so it comes also when this cannot be saved.
    if (entry) await vault.items.update((saved) => promote(saved, entry, same(entry), KEPT)).catch(() => undefined);
  }
  const others = before.filter((entry) => !visiting || !same(visiting)(entry)).slice(0, 12);
  if (others.length === 0) return;

  const { root, body, actions } = panel(t('recentItems'), 'recent-items');
  /** Where the price of each goes. The rest stays as it is, so that nothing blinks when they come. */
  const prices = new Map<string, HTMLElement>();
  const tile = (entry: Entry) => {
    const numbers = h('span', { class: 'rn-tile-numbers' });
    prices.set(`${entry.type}:${entry.id}`, numbers);
    return h(
      'li',
      {},
      h(
        'a',
        { class: 'rn-tile', href: `/${entry.type === 'Asset' ? 'catalog' : 'bundles'}/${entry.id}/item`, title: entry.name },
        picture(api.thumbnails.get(entry.type === 'Asset' ? 'Asset' : 'BundleThumbnail', entry.id)),
        h('span', { class: 'rn-tile-name' }, entry.name),
        numbers,
      ),
    );
  };
  fill(body, h('ul', { class: 'rn-tiles' }, others.map(tile)));
  actions.append(
    button({
      label: t('clear'),
      kind: 'quiet',
      size: 'small',
      onClick: (event) => {
        // The button goes with the row, so the keyboard goes on after it.
        if (event.currentTarget === document.activeElement) focusAfter(root);
        remove();
        void vault.items.clear();
      },
    }),
  );
  const anchor = await first(visiting ? '#item-list-container-recommendations' : '.catalog-header');
  const remove = visiting ? place(root, 'after', anchor) : stack(place, 'after', anchor, 'rn-market-panels', 2, root);
  // Names and pictures are enough to be useful, so prices may arrive or fail later.
  const items = await api.items.many(others, signal).catch(() => []);
  for (const item of items) {
    const price = priceOf(item);
    prices.get(`${item.itemType}:${item.id}`)?.replaceChildren(price ? robux(price) : t(price === 0 ? 'free' : 'offSale'));
  }
};
