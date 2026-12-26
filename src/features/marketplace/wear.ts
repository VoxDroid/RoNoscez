import { askEditor, DONE_EVENT, isAccessory, KINDS, MORE_EVENT, MOST, tellEditor, type Worn } from '../../core/accessories.ts';
import { fill, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { icon } from '../../ui/icons.ts';
import { failure, panel, skeleton } from '../../ui/layout.ts';
import { slide } from '../../ui/motion.ts';
import { picture } from '../../ui/picture.ts';
import { type Change, difference, Steps, same } from './steps.ts';

const GROUPS = ['Clothes', 'Body', 'Animations'] as const;
type Group = 'accessories' | 'off' | (typeof GROUPS)[number];

const CLOTHES: ReadonlySet<number> = new Set([2, 11, 12, 64, 65, 66, 67, 68, 69, 70, 71, 72]);
const ANIMATIONS: ReadonlySet<number> = new Set([48, 49, 50, 51, 52, 53, 54, 55, 56, 61, 78]);

/** Where something that is on belongs. */
export function groupOf(type: number): Exclude<Group, 'off'> {
  if (isAccessory(type)) return 'accessories';
  if (CLOTHES.has(type)) return 'Clothes';
  return ANIMATIONS.has(type) ? 'Animations' : 'Body';
}

/** What is on after everything that was asked for is done. Things keep their place, and new ones come last. */
export function arranged(shown: readonly Worn[], worn: readonly Worn[], waiting: ReadonlyMap<number, boolean>): Worn[] {
  const known = new Map([...shown, ...worn].map((thing) => [thing.id, thing]));
  const on = new Set(worn.map(({ id }) => id));
  for (const [id, wanted] of waiting) {
    if (wanted) on.add(id);
    else on.delete(id);
  }
  return [...known.values()].filter(({ id }) => on.has(id));
}

/** Whether one accessory took the place of another of its kind, though there was room for both. */
export function swapped(before: readonly Worn[], after: readonly Worn[]): boolean {
  const only = (one: readonly Worn[], other: readonly Worn[]) =>
    one.filter((thing) => isAccessory(thing.type) && !other.some(({ id }) => id === thing.id));
  const [on, off] = [only(after, before), only(before, after)];
  const alike = on.length === 1 && off.length === 1 && on[0]?.type === off[0]?.type;
  return alike && before.filter(({ type }) => isAccessory(type)).length < MOST;
}

/** How long Roblox's editor may need until it knows what is on. */
export const LOADING = 10_000;
const TICK = 150;
/** How long nothing may change until it counts as saved, twice. */
export const SETTLE = 120;
/** After this long without an answer the editor is gone. */
export const GONE = 3000;
/** How many of the things that were taken off are kept in view: two rows. */
const MOST_OFF = 10;

/**
 * Lets Roblox's own editor keep up to ten accessories of any kind, and shows
 * next to the avatar what is on at this moment and what was taken off. A press
 * goes to Roblox's editor (editor.ts), which does and saves it like its own.
 */
export const wearMore: Run<'wearMore'> = async ({ api, signal, place, first }) => {
  document.addEventListener(MORE_EVENT, (event) => event.preventDefault(), { signal });
  const side = await first('.left-wrapper');
  const { root, body, detail, actions } = panel(t('accessories'), 'wearing');

  let ready = false;
  let shown: readonly Worn[] = [];
  let off: Worn[] = [];
  /** Whether Roblox's editor was seen to take something off to stay within its own limits. */
  let limited = false;
  /** Whether a press leads anywhere. */
  let live = true;
  let drawn: string | null = null;
  const steps = new Steps();
  /** Everything that was ever on, to show it again before Roblox does. */
  const known = new Map<number, Worn>();
  /** What was on when Roblox had last saved everything. */
  let settled: readonly Worn[] = [];
  /** And what had been taken off by then. */
  let settledOff: Worn[] = [];
  /** Whether something else happened since then than what was asked for here. */
  let unsure = false;
  /** Steps back and forth that wait for that. */
  let later: (-1 | 1)[] = [];
  let calm = 0;
  let timer: ReturnType<typeof setTimeout>;
  /** Since when the editor cannot be read, or 0. */
  let lost = 0;

  const line = h('p', { class: 'rn-note rn-wear-line', role: 'status' });
  const note = h('p', { class: 'rn-note', hidden: true });
  const grids = new Map<Group, HTMLElement>();
  const part = (name: Group, title: string | null, extra = '') => {
    const grid = h('ul', { class: `rn-slots ${extra}` });
    grids.set(name, grid);
    return h('section', {}, title && h('h3', {}, title), grid);
  };
  const all = h(
    'div',
    {},
    part('accessories', null),
    line,
    note,
    part('off', t('takenOff'), 'rn-off'),
    GROUPS.map((name) => part(name, t(`worn_${name}`), 'rn-tight')),
  );
  const free = Array.from({ length: MOST }, () => h('li', { class: 'rn-free', 'aria-hidden': 'true' }));

  const isOn = (id: number) => shown.some((thing) => thing.id === id);
  interface Tile {
    root: HTMLElement;
    press: HTMLButtonElement;
    sign: HTMLElement;
    on: boolean | null;
  }
  const tiles = new Map<number, Tile>();
  const tileOf = ({ id, name, type }: Worn): Tile => {
    let tile = tiles.get(id);
    if (!tile) {
      const sign = h('span', { class: 'rn-worn-sign' });
      const press = h(
        'button',
        {
          type: 'button',
          class: 'rn-worn',
          onClick: () => {
            const change = [[{ id, name, type }, !isOn(id)]] as const;
            // Steps back that still wait were not meant for this one.
            later = [];
            steps.add(change);
            ask(change);
          },
        },
        picture(api.thumbnails.get('Asset', id)),
        sign,
      );
      press.dataset['rnName'] = name;
      tile = { root: h('li', { class: 'rn-new' }, press), press, sign, on: null };
      tiles.set(id, tile);
    }
    return tile;
  };

  const buttons = () => {
    undo.disabled = !live || !(steps.back || unsure);
    redo.disabled = !live || !steps.forth;
  };

  /** Moves every tile to where it belongs. The same tile goes from one list to another, so that it can glide there. */
  const draw = (worn: readonly Worn[]) => {
    const accessories = worn.filter(({ type }) => isAccessory(type));
    const lists = new Map<Group, Worn[]>([...grids.keys()].map((name) => [name, []]));
    for (const thing of worn) lists.get(groupOf(thing.type))?.push(thing);
    lists.set('off', off);
    const focus = document.activeElement;
    const kept = new Set<number>();
    slide(
      [...tiles.values()].map((tile) => tile.root),
      () => {
        for (const [name, grid] of grids) {
          const list = lists.get(name) as Worn[];
          const roots = list.map((thing) => {
            const tile = tileOf(thing);
            const on = name !== 'off';
            kept.add(thing.id);
            if (tile.root.isConnected) tile.root.classList.remove('rn-new');
            if (tile.on !== on) {
              tile.on = on;
              fill(tile.sign, icon(on ? 'close' : 'plus', 14));
              tile.press.setAttribute('aria-label', t(on ? 'takeOff' : 'putBack', thing.name));
            }
            tile.press.disabled = !live || (!on && isAccessory(thing.type) && accessories.length >= MOST);
            return tile.root;
          });
          const wanted = name === 'accessories' ? [...roots, ...free.slice(roots.length)] : roots;
          if (wanted.length !== grid.children.length || wanted.some((node, index) => grid.children[index] !== node))
            grid.replaceChildren(...wanted);
          (grid.parentElement as HTMLElement).hidden = wanted.length === 0;
        }
      },
      true,
    );
    for (const id of tiles.keys()) if (!kept.has(id)) tiles.delete(id);
    if (focus instanceof HTMLElement && focus !== document.activeElement && root.contains(focus))
      focus.focus({ preventScroll: true });
    detail.textContent = t('foundOf', full(accessories.length), full(MOST));
    buttons();
    note.hidden = live && !limited;
    note.textContent = t(live ? 'wearLimits' : 'wearStill');
    describe(null);
  };

  /** The line below the slots: what the pointer is on, or else how many there are of each kind. */
  const describe = (target: EventTarget | null) => {
    const press = target instanceof Element ? target.closest<HTMLElement>('.rn-worn') : null;
    const counts = (['Hat', 'Hair', 'Face', 'Ear', 'Eye', 'Neck', 'Shoulder', 'Front', 'Back', 'Waist'] as const)
      .map((kind) => ({ name: t(`wear_${kind}`), count: shown.filter(({ type }) => type === KINDS[kind]).length }))
      .filter(({ count }) => count > 0)
      .map(({ name, count }) => `${name} ${full(count)}`);
    line.textContent = press?.dataset['rnName'] ?? counts.join(' · ');
  };
  root.addEventListener('pointerover', (event) => describe(event.target), { signal });
  root.addEventListener('focusin', (event) => describe(event.target), { signal });
  root.addEventListener('pointerleave', () => describe(null), { signal });

  const show = (next: readonly Worn[]) => {
    if (!ready) fill(body, all);
    ready = true;
    for (const thing of next) known.set(thing.id, thing);
    const ids = new Set(next.map(({ id }) => id));
    const gone = shown.filter(({ id }) => !ids.has(id));
    off = [...gone, ...off.filter((thing) => !gone.includes(thing))].filter(({ id }) => !ids.has(id)).slice(0, MOST_OFF);
    shown = next;
    draw(next);
  };

  /** Follows Roblox's editor. Says whether it could be read. */
  const update = (asked: Change | null = null): boolean => {
    if (!live) return false;
    const { open, worn, waiting } = askEditor();
    if (!worn) {
      lost ||= Date.now();
      live = !ready || Date.now() - lost < GONE;
      if (live) wait();
      else draw(shown);
      return false;
    }
    lost = 0;
    const next = arranged([...shown, ...known.values()], worn, waiting);
    const key = next.map(({ id }) => id).join();
    const change = difference(shown, next);
    // Something that was not asked for here: a card of Roblox, or Roblox that turned something down.
    if (ready && !same(asked ?? [], change)) unsure = true;
    if (key !== drawn) {
      drawn = key;
      limited = !open && (limited || swapped(shown, next));
      show(next);
      calm = 0;
      wait();
    }
    return true;
  };

  /** Looks again until Roblox has saved, and that twice, because its last change may come a moment later. */
  const wait = () => {
    if (!ready || signal.aborted) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const before = drawn;
      if (!update()) return;
      const { busy, waiting } = askEditor();
      if (before === drawn && !busy && waiting.size === 0) calm++;
      else calm = 0;
      if (calm < 2) wait();
      else settle();
    }, SETTLE);
  };

  /**
   * What is on now is what was saved. When that is not what the steps led to,
   * they go back to the last time that they were right, with one step from
   * there to here. So a step never does something that did not happen.
   */
  const settle = () => {
    calm = 0;
    if (unsure) {
      steps.restore();
      const change = difference(settled, shown);
      // Roblox turned it down, so there is nothing to go back from, and nothing was taken off.
      if (change.length === 0) {
        later = [];
        off = settledOff;
        draw(shown);
      }
      // From nothing on at all, with nothing done yet, Roblox was only late.
      else if (settled.length > 0 || steps.back || steps.forth) steps.add(change);
    }
    unsure = false;
    steps.keep();
    settled = shown;
    settledOff = off;
    buttons();
    const by = later.shift();
    if (by) go(by);
  };

  const ask = (change: Change) => {
    tellEditor(change.map(([{ id }, on]) => [id, on]));
    if (!update(change)) unsure = true;
    calm = 0;
    wait();
  };
  const go = (by: -1 | 1) => {
    // Where back leads to is only known once Roblox is done.
    if (unsure) {
      later.push(by);
      return;
    }
    const change = by === 1 ? steps.forth : steps.back;
    if (!change || !live) {
      later = [];
      return;
    }
    steps.move(by);
    ask(change);
  };
  const undo = button({
    label: t('undo'),
    icon: 'undo',
    kind: 'quiet',
    size: 'small',
    iconOnly: true,
    onClick: () => go(-1),
  });
  const redo = button({
    label: t('redo'),
    icon: 'redo',
    kind: 'quiet',
    size: 'small',
    iconOnly: true,
    onClick: () => go(1),
  });

  /** Goes along with everything that happens from here on. */
  const follow = () => {
    actions.append(undo, redo);
    settled = shown;
    document.addEventListener(
      'keydown',
      (event) => {
        const { target, shiftKey, altKey } = event;
        const key = event.key.toLowerCase();
        const typing =
          target instanceof Element && target.closest('input, textarea, select, [contenteditable], dialog, [role=dialog]');
        if (!event.isTrusted || event.defaultPrevented || typing || altKey || !(event.ctrlKey || event.metaKey)) return;
        if (key !== 'z' && (key !== 'y' || shiftKey)) return;
        event.preventDefault();
        go(key === 'y' || shiftKey ? 1 : -1);
      },
      { signal },
    );
    document.addEventListener(DONE_EVENT, () => update(), { signal });
    // Whatever Roblox puts on or takes off, its cards show it, so then it is time to look.
    let asked = false;
    const changes = new MutationObserver(() => {
      if (asked) return;
      asked = true;
      requestAnimationFrame(() => {
        asked = false;
        if (!signal.aborted) update();
      });
    });
    changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'src'] });
    signal.addEventListener('abort', () => {
      changes.disconnect();
      clearTimeout(timer);
    });
  };

  const start = async () => {
    live = true;
    fill(body, skeleton(5, 'tile'));
    const until = Date.now() + LOADING;
    // Before Roblox knows what is on, its list is there but empty.
    while (!askEditor().worn?.length && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, TICK));
      if (signal.aborted) return;
    }
    live = update();
    if (live) return follow();
    try {
      show(await api.avatar.worn(signal));
    } catch (error) {
      if (!signal.aborted)
        fill(
          body,
          failure(error, () => void start()),
        );
    }
  };

  place(root, 'append', side);
  await start();
};
