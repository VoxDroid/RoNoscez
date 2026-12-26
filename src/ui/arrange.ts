import { fill, h } from '../core/dom.ts';
import { t } from '../core/i18n.ts';
import type { Cell } from '../core/vault.ts';
import { button, toggle } from './controls.ts';
import { icon } from './icons.ts';
import { openDialog } from './overlays.ts';

export interface Row {
  /** What the row is saved as. */
  name: string;
  /** What people read. */
  label: string;
  /** What Roblox says about it, in smaller letters. */
  about?: string;
  /** Some of the pictures in it, by which people know it. */
  pictures?: () => string[];
  element: HTMLElement;
  /** Earlier parts of the same row. Roblox splits one up, and shows its title twice. */
  also?: HTMLElement[];
  /** Somebody paid for it, so Roblox's rules do not let an extension hide it. */
  paid: boolean;
}

export interface Arrangement {
  order: string[];
  hidden: string[];
}

/** Takes one name out and puts it back in at another place. */
export function moveName(names: readonly string[], from: number, to: number): string[] {
  const rest = names.toSpliced(from, 1);
  return rest.toSpliced(to, 0, names[from] as string);
}

/** Sorts what is in the order. Anything new stays where Roblox put it. */
export function arrangeNames(names: readonly string[], order: readonly string[]): string[] {
  const sorted = [...new Set(order)].filter((name) => names.includes(name));
  const known = new Set(sorted);
  return names.map((name) => (known.has(name) ? (sorted.shift() as string) : name));
}

/**
 * A new order for the rows that are on the page, in the saved order. Rows that
 * Roblox has not loaded yet keep their place in it.
 */
export function mergeOrder(names: readonly string[], order: readonly string[]): string[] {
  const here = new Set(names);
  const rest = [...names];
  const merged = [...new Set(order)].map((name) => (here.has(name) ? (rest.shift() as string) : name));
  return [...merged, ...rest];
}

/** What can be arranged in a page: what Roblox put there, and each of the rows that RoNoscez keeps together in one box. */
export const piecesIn = (parent: Element): HTMLElement[] =>
  ([...parent.children] as HTMLElement[]).flatMap((child) =>
    child.querySelector(':scope > [data-rn-row]')
      ? ([...child.children] as HTMLElement[]).sort((a, b) => placeOf(a) - placeOf(b))
      : [child],
  );
const placeOf = (element: HTMLElement) => Number(element.style.getPropertyValue('--rn-place'));

/** Whether something else than this arrangement takes it off the page, as when another setting hides it. */
function offPage(element: HTMLElement): boolean {
  const off = element.classList.contains('rn-row-off');
  element.classList.remove('rn-row-off');
  const gone = getComputedStyle(element).display === 'none';
  element.classList.toggle('rn-row-off', off);
  return gone;
}
/** The rows to offer in the window: a switch for one that is not on the page anyway would do nothing that can be seen. */
const offered = (rows: readonly Row[]) => rows.filter(({ element, also = [] }) => ![element, ...also].every(offPage));

export interface ArrangeOptions {
  cell: Cell<Arrangement>;
  title: string;
  signal: AbortSignal;
  /** The element with the rows. Looked up every time, because Roblox may have drawn it again. */
  parentNow: () => HTMLElement | null;
  findRows: (parent: Element) => Row[];
  /** Runs after everything has its place. */
  applied?: () => void;
}

/** Lets people put the parts of a page in another order, and leave some out. */
export async function arranger({ cell, title, signal, parentNow, findRows, applied }: ArrangeOptions) {
  let saved: Arrangement = { order: [], hidden: [] };
  let touched: HTMLElement[] = [];
  /** Brings the open window up to date: with rows that Roblox added since, or as another tab left it when `changed`. */
  let refresh: (changed?: boolean) => void = () => undefined;

  const clear = () => {
    for (const element of touched) {
      element.style.order = element.style.getPropertyValue('--rn-place');
      element.classList.remove('rn-row-off', 'rn-home-rows', 'rn-row-again');
    }
    touched = [];
  };
  /** Only styles change. Moving the elements themselves would confuse Roblox's own code. */
  const apply = () => {
    clear();
    const parent = parentNow();
    if (!parent) return;
    refresh();
    const rows = findRows(parent);
    const split = rows.some(({ also }) => also?.length);
    if (saved.order.length + saved.hidden.length === 0 && !split) return;
    const byName = new Map(rows.map((row) => [row.name, row]));
    const arranged = arrangeNames(
      rows.map((row) => row.name),
      saved.order,
    );
    const children = piecesIn(parent);
    const places = rows.map((row) => row.element).sort((a, b) => children.indexOf(a) - children.indexOf(b));
    const slots = new Map(places.map((place, index) => [place, byName.get(arranged[index] as string)]));
    parent.classList.add('rn-home-rows');
    touched.push(parent);
    for (const [index, child] of children.entries()) {
      const row = slots.get(child);
      const element = row?.element ?? child;
      element.style.order = String(index);
      element.classList.toggle('rn-row-off', row !== undefined && !row.paid && saved.hidden.includes(row.name));
      touched.push(element);
    }
    // All parts of a row are together, under one title.
    for (const { element, also = [] } of rows) {
      element.classList.toggle('rn-row-again', also.length > 0);
      for (const part of also) {
        part.style.order = element.style.order;
        part.classList.toggle('rn-row-off', element.classList.contains('rn-row-off'));
        touched.push(part);
      }
    }
    // What RoNoscez adds below a row belongs to it, and goes where it goes.
    const parts = new Set(rows.flatMap(({ also = [] }) => also));
    let above: HTMLElement | null = null;
    for (const child of children) {
      if (slots.has(child) || parts.has(child)) above = child;
      else if (!child.matches('.rn')) above = null;
      else if (above) child.style.order = above.style.order;
    }
    applied?.();
  };

  let waiting = false;
  const soon = () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      if (!signal.aborted) apply();
    });
  };

  /** How many changes made in the window are on their way into the storage. */
  let saving = 0;
  /** Takes over what the storage says. */
  const hear = (next: Arrangement) => {
    // Until the last one is there, it tells about moments that are over.
    if (saving > 0) return;
    // What comes back from a change made here is drawn already.
    const elsewhere = JSON.stringify(next) !== JSON.stringify(saved);
    saved = next;
    soon();
    if (elsewhere) refresh(true);
  };

  const open = () => {
    const list = h('ul', { class: 'rn-rows rn-arranged' });
    let rows: Row[] = [];
    let known = new Map<string, Row>();
    /** The names in the window, from the top. */
    let names: string[] = [];
    const labelOf = (name: string) => (known.get(name) as Row).label;
    const take = (found: Row[]) => {
      rows = offered(found);
      known = new Map(found.map((row) => [row.name, row]));
      const shown = new Set(rows.map((row) => row.name));
      // Sorted with all of them first, so that the window has the order that the page has.
      names = arrangeNames(
        found.map((row) => row.name),
        saved.order,
      ).filter((name) => shown.has(name));
    };
    const parent = parentNow();
    take(parent ? findRows(parent) : []);
    const save = (next: Arrangement) => {
      saved = next;
      apply();
      saving++;
      void cell.set(next).finally(async () => {
        saving--;
        // Another tab may have changed something in the meantime.
        hear(await cell.get());
      });
    };
    const put = (from: number, to: number) => {
      names = moveName(names, from, to);
      save({ ...saved, order: mergeOrder(names, saved.order) });
      draw();
    };
    const move = (name: string, step: -1 | 1) => {
      const from = names.indexOf(name);
      put(from, from + step);
      const moved = list.children[from + step] as HTMLElement;
      moved.classList.add(step === 1 ? 'rn-from-above' : 'rn-from-below');
      list.children[from]?.classList.add(step === 1 ? 'rn-from-below' : 'rn-from-above');
      const buttons = moved.querySelectorAll<HTMLButtonElement>('.rn-square');
      (buttons[step === 1 ? 1 : 0]?.disabled ? buttons[step === 1 ? 0 : 1] : buttons[step === 1 ? 1 : 0])?.focus();
    };
    /** Carries a row with the pointer. The others step aside, and nothing is saved before it is let go. */
    const lift = (name: string, event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const grip = event.currentTarget as HTMLElement;
      const items = [...list.children] as HTMLElement[];
      const from = names.indexOf(name);
      const item = items[from] as HTMLElement;
      const top = () => list.getBoundingClientRect().top;
      const start = event.clientY - top();
      const middles = items.map((other) => {
        const box = other.getBoundingClientRect();
        return box.top - top() + box.height / 2;
      });
      const step = item.offsetHeight + 4;
      let to = from;
      const done = new AbortController();
      const end = (keep: boolean) => {
        done.abort();
        list.classList.remove('rn-carrying');
        item.classList.remove('rn-lifted');
        for (const other of items) other.style.removeProperty('translate');
        if (keep && to !== from) put(from, to);
        // What another tab changed while the row was carried had to wait.
        else refresh(true);
      };
      const follow = (now: PointerEvent) => {
        const way = now.clientY - top() - start;
        // A row makes room as soon as the edge that comes first is over its middle.
        const edge = (middles[from] as number) + way + (Math.sign(way) * step) / 2;
        to = middles.filter((other, index) => index !== from && other < edge).length;
        for (const [index, other] of items.entries()) {
          const aside = index > from && index <= to ? -step : index < from && index >= to ? step : 0;
          other.style.translate = `0 ${index === from ? way : aside}px`;
        }
        // In a long list, the way goes on beyond the edge.
        item.scrollIntoView({ block: 'nearest' });
      };
      grip.setPointerCapture(event.pointerId);
      list.classList.add('rn-carrying');
      item.classList.add('rn-lifted');
      grip.addEventListener('pointermove', follow, { signal: done.signal });
      grip.addEventListener('pointerup', () => end(true), { signal: done.signal });
      grip.addEventListener('pointercancel', () => end(false), { signal: done.signal });
    };
    const arrow = (name: string, step: -1 | 1, off: boolean) => {
      const element = button({
        label: t(step === -1 ? 'moveUp' : 'moveDown', labelOf(name)),
        icon: step === -1 ? 'up' : 'chevron',
        kind: 'quiet',
        size: 'small',
        iconOnly: true,
        onClick: () => move(name, step),
      });
      element.disabled = off;
      return element;
    };
    const original = button({
      label: t('originalOrder'),
      size: 'small',
      onClick: () => {
        save({ order: [], hidden: [] });
        names = rows.map((row) => row.name);
        draw();
      },
    });
    const draw = () => {
      const anyPictures = rows.some((row) => row.pictures?.().length);
      original.disabled = saved.order.length + saved.hidden.length === 0;
      fill(
        list,
        names.map((name, index) => {
          const { paid, about, pictures } = known.get(name) as Row;
          const shown = pictures?.() ?? [];
          const entry = h(
            'li',
            { class: `rn-row ${saved.hidden.includes(name) ? 'rn-left-out' : ''}` },
            h('span', { class: 'rn-grip', onPointerdown: (event: PointerEvent) => lift(name, event) }, icon('grip')),
            anyPictures &&
              h(
                'span',
                { class: 'rn-glimpse' },
                shown.map((src) => h('img', { src, alt: '', draggable: 'false' })),
              ),
            h(
              'div',
              { class: 'rn-row-text' },
              h('strong', { title: labelOf(name) }, labelOf(name)),
              (paid || about) && h('p', {}, paid ? t('rowPaid') : about),
            ),
            arrow(name, -1, index === 0),
            arrow(name, 1, index === names.length - 1),
            !paid &&
              toggle(t('showRow', labelOf(name)), !saved.hidden.includes(name), (on) => {
                save({ ...saved, hidden: on ? saved.hidden.filter((other) => other !== name) : [...saved.hidden, name] });
                entry.classList.toggle('rn-left-out', !on);
                original.disabled = saved.order.length + saved.hidden.length === 0;
              }),
          );
          return entry;
        }),
      );
    };
    draw();
    refresh = (changed = false) => {
      const now = parentNow();
      if (!list.isConnected || !now || list.classList.contains('rn-carrying')) return;
      const found = findRows(now);
      if (!changed && offered(found).every(({ name }) => names.includes(name))) return;
      // The keyboard stays with its row, on the same button.
      const entry = [...list.children].findIndex((other) => other.contains(document.activeElement));
      const buttonsOf = (at: number) => [...(list.children[at]?.querySelectorAll('button') ?? [])];
      const held = buttonsOf(entry).indexOf(document.activeElement as HTMLButtonElement);
      const name = names[entry] as string;
      take(found);
      draw();
      if (entry < 0) return;
      const buttons = buttonsOf(names.indexOf(name));
      // The row can be gone, and at the end of the list one of the arrows cannot be pressed.
      const next = buttons[held]?.disabled ? buttons[1 - held] : buttons[held];
      (next ?? list.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
    };
    openDialog(title, [h('p', { class: 'rn-lead' }, t('arrangeAbout')), list, h('div', { class: 'rn-foot' }, original)], signal);
  };

  signal.addEventListener('abort', clear);
  cell.onChange(hear, signal);
  saved = await cell.get();
  return { soon, open };
}
