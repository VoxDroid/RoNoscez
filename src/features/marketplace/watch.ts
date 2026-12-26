import { fullPriceOf, type Item, type ItemType, priceOf } from '../../api/items.ts';
import { type Child, fill, focusAfter, h } from '../../core/dom.ts';
import { day } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { MOST_WATCHED, promote, type Watched } from '../../core/vault.ts';
import { button, onceButton } from '../../ui/controls.ts';
import { type IconName, icon } from '../../ui/icons.ts';
import { moreList, panel } from '../../ui/layout.ts';
import { toast } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { robux } from '../../ui/robux.ts';
import { stack } from '../../ui/stack.ts';
import { HOME_ANCHOR, homePanel } from '../home/panels.ts';
import type { ItemPage } from './facts.ts';

/** One row in a wide window, so that the search results stay near. */
const STEP = 6;

export type Change = 'cheaper' | 'dearer' | 'gone' | 'back' | null;

/** What happened to a price since somebody began to follow it. */
export function changeOf(before: number | null, now: number | null): Change {
  if (before === now) return null;
  if (now === null) return 'gone';
  if (before === null) return 'back';
  return now < before ? 'cheaper' : 'dearer';
}

type Saved = Pick<Watched, 'price' | 'full'>;
/** What somebody pays can also change with their membership, and that says nothing about the price. */
const nowOf = ({ full }: Saved, item: Item) => (full ? fullPriceOf(item) : priceOf(item));
const changeIn = (entry: Saved, item: Item): Change => changeOf(entry.price, nowOf(entry, item));

/**
 * Once the check is gone, the second half of a double click on it lands on the link of the tile. Roblox opens links
 * itself from further up in the page, also ones that were told not to.
 */
function stayHere(event: MouseEvent): void {
  if (event.detail < 2) return;
  event.preventDefault();
  event.stopPropagation();
}

const keyOf = ({ id, type }: { id: number; type: ItemType }) => `${type}:${id}`;
const linkOf = ({ id, type }: { id: number; type: ItemType }) => `/${type === 'Asset' ? 'catalog' : 'bundles'}/${id}/item`;

/** Follows the prices of items: a button on their pages, and a row that says what changed. */
export const priceWatch: Run<'priceWatch'> = async ({ api, vault, page, signal, place, first }) => {
  if (page.kind === 'item') {
    const { id, type } = page as ItemPage;
    const anchor = await first('.price-row-container');
    const item = await api.items.get(id, type, signal);
    const same = (other: Watched) => other.id === id && other.type === type;
    const slot = h('div', { class: 'rn rn-watch-price' });
    const flip = async () => {
      const entry = { id, type, name: item.name, price: fullPriceOf(item), at: Date.now(), full: true };
      const list = await vault.watched.update((saved) =>
        saved.some(same) ? saved.filter((other) => !same(other)) : promote(saved, entry, same, MOST_WATCHED),
      );
      toast(t(list.some(same) ? 'watchStarted' : 'watchStopped', item.name));
    };
    const draw = (list: readonly Watched[]) => {
      const entry = list.find(same);
      const focused = slot.contains(document.activeElement);
      const control = button({
        label: t(entry ? 'watching' : 'watchPrice'),
        icon: 'eye',
        kind: 'quiet',
        size: 'small',
        onClick: () => void flip(),
      });
      control.setAttribute('aria-pressed', String(entry !== undefined));
      const before = entry && changeIn(entry, item) !== null;
      fill(
        slot,
        control,
        before &&
          h(
            'span',
            { class: 'rn-was', title: day(entry.at) },
            t('priceWas'),
            entry.price === null ? t('offSale') : priceText(entry.price),
          ),
      );
      if (focused) control.focus();
    };
    draw(await vault.watched.get());
    vault.watched.onChange(draw, signal);
    place(slot, 'after', anchor);
    return;
  }

  const home = page.kind === 'home';
  const anchor = await first(home ? HOME_ANCHOR : '.catalog-header');
  const { root, body } = panel(t('watchedItems'), 'watched');
  root.hidden = true;
  const known = new Map<string, Item>();
  /** An answer can come after the list has changed again. */
  let latest: readonly Watched[] = [];
  const same = (entry: Watched) => (other: Watched) => keyOf(other) === keyOf(entry);
  /** Puts this in the place of what is saved about the same thing. */
  const save = (entry: Watched) => vault.watched.update((saved) => saved.map((other) => (same(entry)(other) ? entry : other)));
  /** The news was read, and from here on the next change is one. */
  const keep = (entry: Watched, item: Item) => {
    void save({ ...entry, price: fullPriceOf(item), full: true, at: Date.now() });
    toast(t('watchStarted', entry.name), 'check', () => void save(entry));
  };
  const stop = (entry: Watched) => {
    const at = latest.indexOf(entry);
    void vault.watched.update((saved) => saved.filter((other) => !same(entry)(other)));
    // The price from which it was watched cannot be looked up again.
    toast(t('watchStopped', entry.name), 'check', () => {
      void vault.watched.update((saved) =>
        saved.some(same(entry)) ? saved : saved.toSpliced(at, 0, entry).slice(0, MOST_WATCHED),
      );
    });
  };
  const corner = (name: 'keep' | 'stop', label: string, sign: IconName, onClick: () => void) => {
    const control = onceButton({ label, icon: sign, size: 'small', iconOnly: true, onClick });
    control.classList.add(`rn-watch-${name}`);
    return control;
  };
  const tile = (entry: Watched, item: Item, change: Change) => {
    const now = priceOf(item);
    return h(
      'div',
      { class: 'rn-watched-item' },
      h(
        'a',
        {
          class: 'rn-tile',
          href: linkOf(entry),
          title: entry.name,
          onClick: stayHere,
        },
        picture(api.thumbnails.get(entry.type === 'Asset' ? 'Asset' : 'BundleThumbnail', entry.id)),
        h('span', { class: 'rn-tile-name' }, entry.name),
        change !== 'gone' && h('span', { class: 'rn-tile-numbers' }, now === null ? t('offSale') : priceText(now)),
        change &&
          h('span', { class: `rn-change rn-${change}`, title: day(entry.at) }, words(change, entry.price, nowOf(entry, item))),
      ),
      change && corner('keep', t('watchFromNow', entry.name), 'check', () => keep(entry, item)),
      corner('stop', t('watchStop', entry.name), 'close', () => stop(entry)),
    );
  };
  const draw = (list: readonly Watched[]) => {
    const rows = list.flatMap((entry) => {
      const item = known.get(keyOf(entry));
      // One that Roblox does not know any more says nothing about its price.
      if (!item) return [];
      const change = changeIn(entry, item);
      return change || !home ? [{ entry, item, change }] : [];
    });
    // What changed is what somebody is waiting for.
    rows.sort((a, b) => Number(!a.change) - Number(!b.change));
    root.hidden = rows.length === 0;
    if (!root.hidden) show();
    // Also after a press on a button of a tile: then the next one is in its place.
    const tiles = () => [...body.querySelectorAll<HTMLElement>('.rn-watched-item')];
    const held = document.activeElement as HTMLElement;
    const at = tiles().findIndex((one) => one.contains(held));
    // As many as somebody has opened already stay open.
    const open = Math.max(STEP, tiles().length);
    fill(
      body,
      moreList(rows, ({ entry, item, change }) => tile(entry, item, change), STEP, 'rn-tiles', open),
    );
    if (at < 0) return;
    const next = tiles()
      .slice(0, at + 1)
      .at(-1);
    if (!next) return focusAfter(root);
    // Never on a cross after a check: the next press of the same key would take something away.
    const wanted = held.matches('a') ? 'a' : held.matches('.rn-watch-keep') ? '.rn-watch-keep, a' : '.rn-watch-stop';
    [...next.querySelectorAll<HTMLElement>(wanted)].at(-1)?.focus();
  };
  /** Puts the row in the page once there is something in it. */
  let placed = false;
  const show = () => {
    if (placed) return;
    placed = true;
    if (home) homePanel(place, anchor, 'prices', root);
    else stack(place, 'after', anchor, 'rn-market-panels', 1, root);
  };
  const update = async (list: readonly Watched[]) => {
    latest = list;
    draw(latest);
    const missing = list.filter((entry) => !known.has(keyOf(entry)));
    // Nobody is waiting for this, so when Roblox is busy the row stays away.
    const found = missing.length > 0 ? await api.items.many(missing, signal).catch(() => []) : [];
    for (const item of found) known.set(keyOf({ id: item.id, type: item.itemType }), item);
    if (!signal.aborted) draw(latest);
  };
  vault.watched.onChange((list) => void update(list), signal);
  await update(await vault.watched.get());
};

const priceText = (price: number): Child => (price === 0 ? t('free') : robux(price));

function words(change: Exclude<Change, null>, before: number | null, now: number | null): Child {
  if (change === 'gone') return t('priceGone');
  if (change === 'back') return t('priceBack');
  return [icon('arrow', 14), robux(Math.abs((now as number) - (before as number)))];
}
