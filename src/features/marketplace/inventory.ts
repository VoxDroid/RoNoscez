import { type Item, isLimited, priceOf } from '../../api/items.ts';
import { currentUser, type Owned } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { day, full, moment } from '../../core/format.ts';
import { ApiError, together } from '../../core/http.ts';
import { t } from '../../core/i18n.ts';
import { markRoot } from '../../core/root.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { empty, type Fact, facts, failure, skeleton } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { robux } from '../../ui/robux.ts';

type Sort = 'newest' | 'oldest' | 'name' | 'dearest';
type State = 'any' | 'sale' | 'off' | 'limited';

/** Things for making experiences. They have pages of their own, and nobody wears them. */
const FOR_CREATORS = new Set([3, 10, 13, 24, 38, 40, 62]);
/** How many times 100 things of one kind are read. */
const PAGES = 20;
const STEP = 48;

interface Thing extends Owned {
  href: string;
  /** The kind that it is of, in the words of Roblox, and what that belongs to. */
  group: string;
  kind: string;
}

/** Sorts things. `priceOf` says what each costs today, or nothing when nobody can buy it. */
export function sortThings<T extends Owned>(
  things: readonly T[],
  sort: Sort,
  costs: (thing: T) => number | null = () => null,
): T[] {
  // What has no date comes last either way.
  const since = ({ created }: T, none: number) => created ?? none;
  const by: Record<Sort, (a: T, b: T) => number> = {
    newest: (a, b) => since(b, 0) - since(a, 0),
    oldest: (a, b) => since(a, Number.MAX_VALUE) - since(b, Number.MAX_VALUE),
    name: (a, b) => a.assetName.localeCompare(b.assetName),
    dearest: (a, b) => (costs(b) ?? -1) - (costs(a) ?? -1),
  };
  // Where two are alike, such as two that cost the same, the newer one comes first.
  return [...things].sort((a, b) => by[sort](a, b) || by.newest(a, b));
}

/** Puts these in, in this order. What can stay where it is does, and keeps its focus. */
function keepIn(into: Element, wanted: readonly Element[]): void {
  const staying = new Set(wanted);
  for (const child of [...into.children]) if (!staying.has(child)) child.remove();
  wanted.forEach((element, index) => {
    if (into.children[index] !== element) into.insertBefore(element, into.children[index] ?? null);
  });
}

const isForbidden = (error: unknown) => error instanceof ApiError && error.kind === 'forbidden';

/**
 * Everything in an inventory at once, on its own page: to search, sort and
 * filter, with how much there is of each kind and what it would cost today.
 * Roblox shows one kind at a time and has none of that. Nothing is read before
 * somebody comes near it.
 */
export const inventorySearch: Run<'inventorySearch'> = async ({ api, page, signal, place, first }) => {
  const heading = await first('#inventory-container h1');
  // Who is signed in is only known once the page is there.
  const id = (page as { id: number | null }).id ?? currentUser();
  if (id === null) return;
  // There is nothing to search where Roblox says that nobody may look.
  const closed = id !== currentUser() && (await api.users.collectibles(id, signal).then(() => false, isForbidden));
  if (closed || signal.aborted) return;
  let things: Thing[] = [];
  let complete = true;
  /** By kind and number, because an item and a bundle can have the same number. */
  const items = new Map<string, Item>();
  const itemOf = ({ type, assetId }: Thing) => items.get(`${type} ${assetId}`);
  /** Whether Roblox has been asked what everything costs, with or without an answer. */
  let priced = false;
  let open = false;
  let text = '';
  /** A group of kinds, and one of them, or empty texts for all. */
  let group = '';
  let kind = '';
  let sort: Sort = 'newest';
  let state: State = 'any';
  let limit = STEP;
  let reading: Promise<void> | null = null;
  /** After a failure, only a press asks again. */
  let failed = false;

  const markOpen = markRoot('data-rn-inventory', () => (open ? '' : null), signal);
  const costs = (thing: Thing) => {
    const item = itemOf(thing);
    return item ? priceOf(item) : null;
  };
  const fits: Record<State, (thing: Thing) => boolean> = {
    any: () => true,
    sale: (thing) => costs(thing) !== null,
    off: (thing) => itemOf(thing) !== undefined && costs(thing) === null,
    limited: (thing) => {
      const item = itemOf(thing);
      return item !== undefined && isLimited(item);
    },
  };

  const status = h('p', { class: 'rn-note', role: 'status' });
  const numbers = h('div');
  const groups = h('div', { class: 'rn-chips', role: 'group', 'aria-label': t('kind') });
  const kinds = h('div', { class: 'rn-chips rn-chips-more', role: 'group', 'aria-label': t('kind') });
  const list = h('div');
  const view = h('div', { class: 'rn rn-inventory', hidden: true }, numbers, groups, kinds, status, list);

  /** Tiles that were made before, so that nothing blinks while more is coming in. Each copy of a thing has its own. */
  const tiles = new Map<Thing, { entry: HTMLElement; numbers: HTMLElement }>();
  const tile = (thing: Thing): HTMLElement => {
    let made = tiles.get(thing);
    if (!made) {
      const numbers = h('span', { class: 'rn-tile-numbers' });
      const entry = h(
        'li',
        {},
        h(
          'a',
          { class: 'rn-tile', href: thing.href, title: thing.assetName },
          picture(api.thumbnails.get(thing.type === 'Bundle' ? 'BundleThumbnail' : 'Asset', thing.assetId)),
          h('span', { class: 'rn-tile-name' }, thing.assetName),
          numbers,
          thing.created !== null && h('small', { title: moment(thing.created) }, t('ownedSince', day(thing.created))),
        ),
      );
      made = { entry, numbers };
      tiles.set(thing, made);
    }
    // The price comes later than the rest, and is put into the tile that is there.
    if (itemOf(thing) && !made.numbers.firstChild) {
      const price = costs(thing);
      made.numbers.append(price === null ? t('offSale') : price === 0 ? t('free') : robux(price));
    }
    return made.entry;
  };
  const rows = h('ul', { class: 'rn-tiles' });
  const more = button({
    label: t('showMore'),
    onClick: () => {
      const from = limit;
      limit += STEP;
      draw();
      list.querySelectorAll<HTMLElement>('a')[from]?.focus();
    },
  });
  more.classList.add('rn-wide');

  /** One chip for each name, with how many things it has. The same chips stay, and keep their focus. */
  const drawChips = (into: HTMLElement, counts: ReadonlyMap<string, number>, chosen: string, choose: (name: string) => void) => {
    const known = new Map([...into.children].map((chip) => [(chip as HTMLElement).dataset['name'], chip as HTMLElement]));
    const wanted = [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, count]) => {
        const chip =
          known.get(name) ??
          h(
            'button',
            { type: 'button', class: 'rn-chip', 'data-name': name, onClick: () => choose(name) },
            h('span', {}, name),
            h('small'),
          );
        chip.setAttribute('aria-pressed', String(name === chosen));
        chip.toggleAttribute('data-none', count === 0);
        (chip.lastChild as HTMLElement).textContent = full(count);
        return chip;
      });
    keepIn(into, wanted);
  };
  const count = (all: readonly Thing[], found: ReadonlySet<Thing>, nameOf: (thing: Thing) => string) => {
    const counts = new Map<string, number>(all.map((thing) => [nameOf(thing), 0]));
    for (const thing of all) if (found.has(thing)) counts.set(nameOf(thing), (counts.get(nameOf(thing)) as number) + 1);
    return counts;
  };
  /** A number that needs the prices. When Roblox does not tell them, it is left out. */
  const priceFact = (label: string, value: () => string | Node): Fact | null => {
    if (!priced) return { label, value: h('span', { class: 'rn-wait' }) };
    return items.size > 0 ? { label, value: complete ? value() : h('span', {}, value(), '+') } : null;
  };

  const draw = () => {
    markOpen();
    view.hidden = !open;
    toggle.querySelector('span')?.replaceChildren(t(open ? 'backToRoblox' : 'showEverything'));
    toggle.setAttribute('aria-expanded', String(open));
    if (!open) return;
    if (things.length === 0) return;
    const found = things.filter((thing) => fits[state](thing) && thing.assetName.toLowerCase().includes(text));
    const earliest = Math.min(...things.map(({ created }) => created ?? Number.POSITIVE_INFINITY));
    const buyable = things.map(costs).filter((price) => price !== null);
    fill(
      numbers,
      facts(
        { label: t('itemsInAll'), value: `${full(things.length)}${complete ? '' : '+'}` },
        priceFact(t('outfitTotal'), () => robux(buyable.reduce((sum, price) => sum + price, 0))),
        priceFact(t('canBeBought'), () => full(buyable.length)),
        priceFact(t('limitedItems'), () => full(things.filter(fits.limited).length)),
        Number.isFinite(earliest) ? { label: t('firstItem'), value: day(earliest) } : null,
      ),
    );
    const fitting = new Set(found);
    drawChips(
      groups,
      count(things, fitting, (thing) => thing.group),
      group,
      (name) =>
        change(() => {
          group = group === name ? '' : name;
          kind = '';
        }),
    );
    const inside = things.filter((thing) => thing.group === group);
    const parts = count(inside, fitting, (thing) => thing.kind);
    drawChips(kinds, parts.size > 1 ? parts : new Map(), kind, (name) => change(() => (kind = kind === name ? '' : name)));
    kinds.hidden = parts.size < 2;
    const shown = sortThings(
      found.filter((thing) => (group === '' || thing.group === group) && (kind === '' || thing.kind === kind)),
      sort,
      costs,
    );
    status.textContent = t('foundOf', full(shown.length), `${full(things.length)}${complete ? '' : '+'}`);
    keepIn(rows, shown.slice(0, limit).map(tile));
    // Without the prices it is not known yet what is on sale.
    const nothing = !priced && state !== 'any' ? skeleton(6, 'tile') : empty(t('nothingMatches'));
    keepIn(list, [shown.length > 0 ? rows : nothing, ...(shown.length > limit ? [more] : [])]);
  };
  const change = (next: () => void) => {
    next();
    open = true;
    limit = STEP;
    draw();
    void read();
  };

  /** Reads everything once, a kind at a time, and shows what is there so far. */
  const read = (): Promise<void> => {
    reading ??= (async () => {
      fill(list, skeleton(6, 'tile'));
      complete = true;
      try {
        const all = await api.users.shelves(id, signal);
        // Roblox can name one kind in two places. Reading it twice would count everything in it twice.
        const shelves = [...new Map(all.map((shelf) => [`${shelf.type} ${shelf.id}`, shelf])).values()].filter(
          (shelf) => shelf.type === 'Bundle' || !FOR_CREATORS.has(shelf.id),
        );
        // When one kind fails, the others are not asked for further.
        await together(signal, (here) =>
          Promise.all(
            shelves.map(async (shelf) => {
              const { group, name } = shelf;
              const folder = shelf.type === 'Bundle' ? 'bundles' : 'catalog';
              const { data, complete: whole } = await api.users.inventory(id, shelf, PAGES, here);
              complete &&= whole;
              things = [
                ...things,
                ...data.map((entry) => ({ ...entry, href: `/${folder}/${entry.assetId}/item`, group, kind: name })),
              ];
              draw();
            }),
          ),
        );
        if (things.length === 0) {
          fill(list, empty(t('nothingHere')));
          return;
        }
        // Prices make it better, but are not worth failing for.
        const wanted = [...new Map(things.map(({ assetId, type }) => [`${type} ${assetId}`, { id: assetId, type }])).values()];
        const found = await api.items.many(wanted, signal).catch(() => []);
        for (const item of found) items.set(`${item.itemType} ${item.id}`, item);
        priced = true;
        draw();
      } catch (error) {
        if (signal.aborted) return;
        // What was there so far goes, so that the next try does not count it again.
        things = [];
        reading = null;
        failed = true;
        for (const part of [numbers, groups, kinds, status]) fill(part);
        fill(
          list,
          failure(error, () => void read()),
        );
      }
    })();
    return reading;
  };

  const toggle = button({
    label: t('showEverything'),
    size: 'small',
    onClick: () => {
      open = !open;
      draw();
      if (open) void read();
    },
  });
  toggle.setAttribute('aria-expanded', 'false');
  /** Somebody comes near it, so it is worth having at hand. */
  const near = () => {
    if (!failed) void read();
  };
  const bar = h(
    'div',
    { class: 'rn rn-inventory-bar', onPointerenter: near, onFocusin: near },
    h(
      'div',
      { class: 'rn-toolbar' },
      searchBox(t('inventorySearch'), (value) => change(() => (text = value.toLowerCase()))),
      select(
        t('state'),
        (['any', 'sale', 'off', 'limited'] as const).map((value) => ({ value, label: t(`state_${value}`) })),
        state,
        (value) => change(() => (state = value)),
      ),
      select(
        t('sort'),
        (['newest', 'oldest', 'name', 'dearest'] as const).map((value) => ({ value, label: t(`sort_${value}`) })),
        sort,
        (value) => change(() => (sort = value)),
      ),
      toggle,
    ),
  );
  place(bar, 'after', heading);
  place(view, 'after', bar);
};
