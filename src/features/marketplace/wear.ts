import type { ToWear, WornNow } from '../../api/avatar.ts';
import { fill, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { empty, failure, loadInto, moreList, skeleton } from '../../ui/layout.ts';
import { openDialog, toast } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';

/** Roblox takes this many accessories in total. Its own editor stops at three hats and one of everything else. */
export const MOST = 10;

/** The accessories that count towards the ten, with the numbers that Roblox has for them. */
const KINDS = { Hat: 8, Hair: 41, Face: 42, Neck: 43, Shoulder: 44, Front: 45, Back: 46, Waist: 47 };
type Kind = keyof typeof KINDS;

interface Accessory {
  id: number;
  name: string;
}

const isAccessory = ({ assetType }: WornNow) => Object.values(KINDS).includes(assetType.id);

/** Somebody can have a thing twice, but wears it once. */
const unique = (list: readonly Accessory[]) => [...new Map(list.map((thing) => [thing.id, thing])).values()];

/**
 * What to save so that exactly these accessories are worn. Clothes, body,
 * animations and everything else stay as they are, and so does the way in which
 * an accessory that was already on is worn.
 */
export function wearing(now: readonly WornNow[], chosen: readonly number[]): ToWear[] {
  const known = new Map(now.map((asset) => [asset.id, asset]));
  const keep = ({ id, meta }: ToWear): ToWear => (meta === undefined ? { id } : { id, meta });
  return [
    ...now.filter((asset) => !isAccessory(asset)).map(keep),
    ...[...new Set(chosen)].slice(0, MOST).map((id) => keep(known.get(id) ?? { id })),
  ];
}

/** Whether both are the same things, worn in the same way. */
export function same(one: readonly WornNow[], other: readonly WornNow[]): boolean {
  const list = (assets: readonly WornNow[]) =>
    JSON.stringify(assets.map(({ id, meta }) => [id, meta]).sort(([a], [b]) => Number(a) - Number(b)));
  return list(one) === list(other);
}

/** Time to read what went wrong before the page loads again. */
export const READING = 5000;

/** Wears up to ten accessories of any kind, such as ten hats. It saves on a press of its own button only. */
export const wearMore: Run<'wearMore'> = async ({ api, signal, place, first }) => {
  const side = await first('.left-wrapper > .section-content');
  const address = location.pathname;
  // Roblox's own editor still knows the old list, and its next save would bring that back.
  const reload = () => {
    if (location.pathname === address) location.reload();
  };

  const open = () => {
    const body = h('div');
    const closing = new AbortController();
    const here = AbortSignal.any([signal, closing.signal]);
    let saving = false;
    /** Whether anything was sent, whatever came of it. */
    let changed = false;
    const dialog = openDialog(t('wearMore'), body, signal, 'rn-wide-dialog');
    dialog.addEventListener('close', () => {
      closing.abort();
      // A save that is on its way loads the page itself, and leaving now would cut it off.
      if (changed && !saving) reload();
    });

    const start = (message?: string) =>
      loadInto({
        into: body,
        signal: here,
        load: () => Promise.all([api.avatar.worn(here), api.avatar.owner(here)]),
        show: ([before, owner]) => [message && h('p', { class: 'rn-wear-news', role: 'alert' }, message), edit(before, owner)],
      });
    const over = (message: string | null) => {
      saving = false;
      opener.disabled = false;
      if (!here.aborted) {
        if (message) void start(message);
        else dialog.close();
      } else if (changed) {
        if (message) toast(message, 'warning');
        setTimeout(reload, message ? READING : 0);
      }
    };

    /**
     * Saving takes off whatever is not in the list, so the list has to be right:
     * nothing is sent unless it is still the same person, wearing the same things.
     */
    const store = async (before: readonly WornNow[], owner: number, picked: readonly number[]) => {
      saving = true;
      // A second window would start from what is about to change.
      opener.disabled = true;
      try {
        const now = await api.avatar.worn(here);
        if ((await api.avatar.owner(here)) !== owner || !same(before, now)) return over(t('wearOther'));
        here.throwIfAborted();
        changed = true;
        const { success, refused } = await api.avatar.wear(wearing(now, picked));
        over(success && refused.length === 0 ? null : t('wearRefused'));
      } catch {
        over(changed ? t('wearUnsure') : t('wearNotSent'));
      }
    };

    const edit = (before: readonly WornNow[], owner: number) => {
      const was = before.filter(isAccessory).map(({ id }) => id);
      const chosen = new Map<number, Accessory>(before.filter(isAccessory).map(({ id, name }) => [id, { id, name }]));
      let kind: Kind = 'Hat';
      let text = '';
      let things: readonly Accessory[] = [];
      let reading = new AbortController();
      const tiles = new Map<number, HTMLButtonElement>();

      const count = h('p', { class: 'rn-note', role: 'status' });
      const on = h('div', { class: 'rn-tiles rn-worn' });
      const list = h('div');
      const save = button({
        label: t('wearSave'),
        kind: 'primary',
        onClick: () => {
          void store(before, owner, [...chosen.keys()]);
          // What is on its way cannot be changed any more, and it should not look as if it could.
          frame.inert = true;
          save.disabled = true;
          count.textContent = t('wearSaving');
        },
      });

      const tile = (thing: Accessory, label: string, onClick: () => void) =>
        h(
          'button',
          { type: 'button', class: 'rn-tile', title: thing.name, 'aria-label': label, onClick },
          picture(api.thumbnails.get('Asset', thing.id)),
          h('span', { class: 'rn-tile-name' }, thing.name),
        );
      const mark = (id: number, element: HTMLButtonElement) => {
        element.setAttribute('aria-pressed', String(chosen.has(id)));
        element.disabled = !chosen.has(id) && chosen.size >= MOST;
      };
      const paint = () => {
        const isFull = chosen.size >= MOST;
        count.textContent = `${t('wearCount', full(chosen.size), full(MOST))}${isFull ? ` ${t('wearFull')}` : ''}`;
        fill(
          on,
          [...chosen.values()].map((thing) =>
            tile(thing, t('takeOff', thing.name), () => {
              chosen.delete(thing.id);
              paint();
              (on.querySelector('button') ?? tiles.get(thing.id))?.focus();
            }),
          ),
        );
        for (const [id, element] of tiles) mark(id, element);
        save.disabled = chosen.size === was.length && was.every((id) => chosen.has(id));
      };

      const draw = () => {
        tiles.clear();
        const visible = things.filter(({ name }) => name.toLowerCase().includes(text));
        const row = (thing: Accessory) => {
          const element = tile(thing, thing.name, () => {
            if (!chosen.delete(thing.id)) chosen.set(thing.id, thing);
            paint();
          });
          mark(thing.id, element);
          tiles.set(thing.id, element);
          return element;
        };
        fill(list, visible.length > 0 ? moreList(visible, row, 30, 'rn-tiles') : empty(t(text ? 'nothingMatches' : 'wearNone')));
      };
      const read = async () => {
        reading.abort();
        const mine = new AbortController();
        reading = mine;
        const scope = AbortSignal.any([here, mine.signal]);
        things = [];
        tiles.clear();
        fill(list, skeleton(8, 'tile'));
        try {
          const { data } = await api.avatar.owned(KINDS[kind], scope, (soFar) => {
            things = unique(soFar);
            // Only the first page: a list that is drawn again under the pointer is hard to press.
            if (soFar.length > 0 && tiles.size === 0) draw();
          });
          things = unique(data);
          draw();
        } catch (error) {
          const again = () => void read();
          if (!scope.aborted) fill(list, failure(error, again));
        }
      };

      const frame = h(
        'div',
        {},
        on,
        h(
          'div',
          { class: 'rn-toolbar' },
          searchBox(t('searchAvatar'), (value) => {
            text = value.trim().toLowerCase();
            draw();
          }),
          select(
            t('kind'),
            (['Hat', 'Hair', 'Face', 'Neck', 'Shoulder', 'Front', 'Back', 'Waist'] as const).map((value) => ({
              value,
              label: t(`wear_${value}`),
            })),
            kind,
            (value) => {
              kind = value;
              void read();
            },
          ),
        ),
        list,
      );
      paint();
      void read();
      return [count, frame, h('div', { class: 'rn-wear-bar' }, h('p', { class: 'rn-note' }, t('wearAbout')), save)];
    };
    void start();
  };
  const opener = button({ label: t('wearMore'), icon: 'person', size: 'small', onClick: open });
  place(h('div', { class: 'rn rn-wear' }, opener), 'append', side);
};
