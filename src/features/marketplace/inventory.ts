import type { Owned, Shelf } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { day, full, moment } from '../../core/format.ts';
import { together } from '../../core/http.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { empty, loadInto, moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';

type Sort = 'newest' | 'oldest' | 'name';

/** Things for making experiences. They have pages of their own, and nobody wears them. */
const FOR_CREATORS = new Set([3, 10, 13, 24, 38, 40, 62]);
/** How many times 100 things of one kind are read, alone and when everything is. */
const PAGES = 50;
const PAGES_EACH = 10;

interface Thing extends Owned {
  href: string;
}

export function sortThings<T extends Owned>(things: readonly T[], sort: Sort): T[] {
  return [...things].sort((a, b) =>
    sort === 'name' ? a.assetName.localeCompare(b.assetName) : sort === 'newest' ? b.created - a.created : a.created - b.created,
  );
}

/** Searches a whole inventory by name, which Roblox cannot, and says since when each thing is there. */
export const inventorySearch: Run<'inventorySearch'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const heading = await first('#inventory-container h1');

  const load = async (shelves: readonly Shelf[], signal: AbortSignal): Promise<{ things: Thing[]; complete: boolean }> => {
    const pages = shelves.length > 1 ? PAGES_EACH : PAGES;
    const found = await Promise.all(
      shelves.map(async (shelf) => {
        const { data, complete } = await api.users.inventory(id, shelf.id, pages, signal);
        const href = (assetId: number) =>
          FOR_CREATORS.has(shelf.id) ? `https://create.roblox.com/store/asset/${assetId}` : `/catalog/${assetId}/item`;
        return { things: data.map((entry) => ({ ...entry, href: href(entry.assetId) })), complete };
      }),
    );
    return { things: found.flatMap(({ things }) => things), complete: found.every(({ complete }) => complete) };
  };

  const tile = (thing: Thing) =>
    h(
      'a',
      { class: 'rn-tile', href: thing.href, title: thing.assetName },
      picture(api.thumbnails.get('Asset', thing.assetId)),
      h('span', { class: 'rn-tile-name' }, thing.assetName),
      h('span', { class: 'rn-tile-numbers', title: moment(thing.created) }, t('ownedSince', day(thing.created))),
    );

  const show = (shelves: readonly Shelf[], closed: AbortSignal) => {
    const area = h('div');
    let sort: Sort = 'newest';
    let text = '';
    /** Draws the list again. Not there yet while it is loading. */
    let draw: (() => void) | undefined;
    let turn = new AbortController();
    const open = (value: string) => {
      // Another kind was chosen, so the rest of the last one is not needed.
      turn.abort();
      turn = new AbortController();
      const here = AbortSignal.any([closed, turn.signal]);
      const chosen = shelves.filter((shelf) => (value === 'all' ? !FOR_CREATORS.has(shelf.id) : String(shelf.id) === value));
      draw = undefined;
      void loadInto({
        into: area,
        signal: here,
        load: () => together(here, (signal) => load(chosen, signal)),
        show: ({ things, complete }) => {
          const list = h('div');
          draw = () => {
            const visible = sortThings(things, sort).filter((thing) => thing.assetName.toLowerCase().includes(text));
            fill(
              list,
              h(
                'p',
                { class: 'rn-note', role: 'status' },
                t('foundOf', full(visible.length), `${full(things.length)}${complete ? '' : '+'}`),
              ),
              visible.length > 0 ? moreList(visible, tile, 24, 'rn-tiles') : empty(t('nothingMatches')),
            );
          };
          draw();
          return list;
        },
      });
    };
    const kinds = [
      { value: 'all', label: t('everything') },
      ...shelves.map((shelf) => ({ value: String(shelf.id), label: shelf.name })),
    ];
    const sorts = (['newest', 'oldest', 'name'] as const).map((value) => ({ value, label: t(`sort_${value}`) }));
    open('all');
    return [
      h(
        'div',
        { class: 'rn-toolbar' },
        searchBox(t('searchItems'), (value) => {
          text = value.toLowerCase();
          draw?.();
        }),
        select(t('kind'), kinds, 'all', open),
        select(t('sort'), sorts, sort, (value) => {
          sort = value;
          draw?.();
        }),
      ),
      area,
    ];
  };

  const press = () => {
    const body = h('div');
    const closing = new AbortController();
    const closed = AbortSignal.any([signal, closing.signal]);
    openDialog(t('inventorySearch'), body, signal, 'rn-wide-dialog').addEventListener('close', () => closing.abort());
    void loadInto({
      into: body,
      signal: closed,
      load: () => api.users.shelves(id, closed),
      show: (shelves) => show(shelves, closed),
    });
  };
  const start = button({ label: t('inventorySearch'), icon: 'search', size: 'small', onClick: press });
  place(h('div', { class: 'rn rn-pills rn-inventory-search' }, start), 'after', heading);
};
