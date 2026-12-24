import type { ToWear, WornNow } from '../../api/avatar.ts';
import type { Api } from '../../api/index.ts';
import { fill, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { ApiError, type ApiFailure } from '../../core/http.ts';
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
export const READING = 3500;

/** What Roblox answers when it turned a change away, so that nothing happened. */
const TURNED_AWAY: readonly unknown[] = ['busy', 'signedOut', 'forbidden'] satisfies ApiFailure[];

/** Set while a save is on its way or the page is about to load again, also when the feature is turned off and on. */
const busy = new WeakSet<Api>();

/** Wears up to ten accessories of any kind, such as ten hats. It saves on a press of its own button only. */
export const wearMore: Run<'wearMore'> = async ({ api, signal, place, first }) => {
  const side = await first('.left-wrapper > .section-content');
  const address = location.pathname;

  const open = () => {
    if (busy.has(api)) return;
    const news = h('div', { role: 'alert' });
    const content = h('div');
    const closing = new AbortController();
    const here = AbortSignal.any([signal, closing.signal]);
    /** Whether the avatar may have changed since the page was loaded. */
    let changed = false;
    // Roblox's own editor still knows the old list, and its next save would bring that back.
    const leave = (wait: number) => {
      if (!changed || location.pathname !== address) {
        busy.delete(api);
        return;
      }
      busy.add(api);
      setTimeout(() => {
        busy.delete(api);
        // Not a page that was opened in the meantime.
        if (location.pathname === address) location.reload();
      }, wait);
    };
    const dialog = openDialog(t('wearMore'), [news, content], signal, 'rn-wide-dialog');
    dialog.addEventListener('close', () => {
      closing.abort();
      // A save that is on its way loads the page itself, and leaving now would cut it off.
      if (!busy.has(api)) leave(0);
    });

    const start = () =>
      loadInto({
        into: content,
        signal: here,
        load: () => Promise.all([api.avatar.worn(here), api.avatar.owner(here)]),
        show: ([before, owner]) => {
          news.firstElementChild?.append(` ${t('wearNow')}`);
          return edit(before, owner);
        },
      });
    /** `problem` is null when all went well, and empty when there is nothing to tell. */
    const over = (problem: string | null) => {
      if (here.aborted) {
        if (problem) toast(problem, 'warning');
        leave(problem ? READING : 0);
        return;
      }
      busy.delete(api);
      if (problem === null) return dialog.close();
      fill(news, h('p', { class: 'rn-wear-news' }, problem));
      void start();
    };

    /**
     * Saving takes off whatever is not in the list, so the list has to be right:
     * nothing is sent unless it is still the same person, wearing the same things.
     */
    const store = async (before: readonly WornNow[], owner: number, picked: readonly number[]): Promise<string | null> => {
      let asked = false;
      for (let again = true; ; again = false) {
        let sent = false;
        try {
          const person = await api.avatar.owner(here);
          // Last, because it is what the change is based on.
          const now = await api.avatar.worn(here);
          if (person !== owner || !same(before, now)) return t('wearOther');
          here.throwIfAborted();
          sent = asked = true;
          const { success, refused } = await api.avatar.wear(wearing(now, picked));
          changed = true;
          return success && refused.length === 0 ? null : t('wearRefused');
        } catch (error) {
          const kind = error instanceof ApiError && error.kind;
          // Usually Roblox wants a new token, which is there now. It takes another look too, because it may be the token of somebody else.
          if (kind === 'forbidden' && again) continue;
          if (sent && !TURNED_AWAY.includes(kind)) {
            changed = true;
            return t('wearUnsure');
          }
          // Closing the window before anything was sent is a way to call it off.
          return here.aborted && !asked ? '' : t('wearNotSent');
        }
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
          // A second window would start from what is about to change.
          busy.add(api);
          fill(news);
          void store(before, owner, [...chosen.keys()]).then(over);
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
