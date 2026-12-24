import type { ToWear, WornNow } from '../../api/avatar.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { empty, failure, loadInto, moreList, skeleton } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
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

/** Wears up to ten accessories of any kind, such as ten hats. It saves on a press of its own button only. */
export const wearMore: Run<'wearMore'> = async ({ api, signal, place, first }) => {
  const side = await first('.left-wrapper > .section-content');
  if (!currentUser()) return;

  const edit = (before: readonly WornNow[], dialog: HTMLDialogElement, here: AbortSignal) => {
    const start = before.filter(isAccessory).map(({ id }) => id);
    const chosen = new Map<number, Accessory>(before.filter(isAccessory).map(({ id, name }) => [id, { id, name }]));
    let kind: Kind = 'Hat';
    let text = '';
    let things: readonly Accessory[] = [];
    let reading = new AbortController();
    let saving = false;
    /** The latest save, whatever came of it. Null as long as nothing was sent. */
    let latest: Promise<void> | null = null;
    const tiles = new Map<number, HTMLButtonElement>();

    const count = h('p', { class: 'rn-note', role: 'status' });
    const on = h('div', { class: 'rn-tiles rn-worn' });
    const list = h('div');
    const problem = h('div');
    const save = button({ label: t('wearSave'), kind: 'primary', onClick: () => void store() });

    const tile = (thing: Accessory, label: string, onClick: () => void) =>
      h(
        'button',
        { type: 'button', class: 'rn-tile', title: thing.name, 'aria-label': label, onClick },
        picture(api.thumbnails.get('Asset', thing.id)),
        h('span', { class: 'rn-tile-name' }, thing.name),
      );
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
      for (const [id, element] of tiles) {
        element.setAttribute('aria-pressed', String(chosen.has(id)));
        element.disabled = saving || (isFull && !chosen.has(id));
      }
      save.disabled = saving || (chosen.size === start.length && start.every((id) => chosen.has(id)));
    };

    const draw = () => {
      tiles.clear();
      const visible = things.filter(({ name }) => name.toLowerCase().includes(text));
      const row = (thing: Accessory) => {
        const element = tile(thing, thing.name, () => {
          if (!chosen.delete(thing.id)) chosen.set(thing.id, thing);
          paint();
        });
        const isOn = chosen.has(thing.id);
        element.setAttribute('aria-pressed', String(isOn));
        element.disabled = !isOn && chosen.size >= MOST;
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
        if (!scope.aborted)
          fill(
            list,
            failure(error, () => void read()),
          );
      }
    };

    const store = async () => {
      const attempt = async () => {
        // Something may have been put on in another tab since this window opened.
        const now = await api.avatar.worn();
        const { success, refused } = await api.avatar.wear(wearing(now, [...chosen.keys()]));
        if (success && refused.length === 0) dialog.close();
        else fill(problem, h('p', { class: 'rn-note', role: 'alert' }, t('wearRefused')));
      };
      fill(problem);
      saving = true;
      paint();
      latest = attempt().catch((error) => fill(problem, failure(error)));
      await latest;
      saving = false;
      paint();
    };
    // Roblox's own editor still knows the old list, and its next save would bring that back. Also after a save that
    // seemed to fail: it may have worked. Not before it is over, or leaving the page would cut it off.
    dialog.addEventListener('close', () => void latest?.then(() => location.reload()));

    paint();
    void read();
    return [
      count,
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
      h('div', { class: 'rn-wear-bar' }, h('p', { class: 'rn-note' }, t('wearAbout')), save, problem),
    ];
  };

  const open = () => {
    const body = h('div');
    const closing = new AbortController();
    const here = AbortSignal.any([signal, closing.signal]);
    const dialog = openDialog(t('wearMore'), body, signal, 'rn-wide-dialog');
    dialog.addEventListener('close', () => closing.abort());
    void loadInto({ into: body, signal: here, load: () => api.avatar.worn(here), show: (now) => edit(now, dialog, here) });
  };
  place(
    h('div', { class: 'rn rn-wear' }, button({ label: t('wearMore'), icon: 'person', size: 'small', onClick: open })),
    'append',
    side,
  );
};
