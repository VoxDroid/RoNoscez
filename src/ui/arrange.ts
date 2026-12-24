import { fill, h } from '../core/dom.ts';
import { t } from '../core/i18n.ts';
import type { Cell } from '../core/vault.ts';
import { button, toggle } from './controls.ts';
import { openDialog } from './overlays.ts';

export interface Row {
  /** What the row is saved as. */
  name: string;
  /** What people read, when that is something else. */
  label?: string;
  element: HTMLElement;
  /** Somebody paid for it, so Roblox's rules do not let an extension hide it. */
  paid: boolean;
}

export interface Arrangement {
  order: string[];
  hidden: string[];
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

export interface ArrangeOptions {
  cell: Cell<Arrangement>;
  title: string;
  signal: AbortSignal;
  /** The element with the rows. Looked up every time, because Roblox may have drawn it again. */
  parentNow: () => HTMLElement | null;
  findRows: (parent: Element) => Row[];
}

/** Lets people put the parts of a page in another order, and leave some out. */
export async function arranger({ cell, title, signal, parentNow, findRows }: ArrangeOptions) {
  let saved: Arrangement = { order: [], hidden: [] };
  let touched: HTMLElement[] = [];

  const clear = () => {
    for (const element of touched) {
      element.style.removeProperty('order');
      element.classList.remove('rn-row-off', 'rn-home-rows');
    }
    touched = [];
  };
  /** Only styles change. Moving the elements themselves would confuse Roblox's own code. */
  const apply = () => {
    clear();
    if (saved.order.length + saved.hidden.length === 0) return;
    const parent = parentNow();
    if (!parent) return;
    const rows = findRows(parent);
    const byName = new Map(rows.map((row) => [row.name, row]));
    const arranged = arrangeNames(
      rows.map((row) => row.name),
      saved.order,
    );
    const slots = new Map(rows.map((row, index) => [row.element, byName.get(arranged[index] as string)]));
    parent.classList.add('rn-home-rows');
    touched.push(parent);
    for (const [index, child] of ([...parent.children] as HTMLElement[]).entries()) {
      const row = slots.get(child);
      const element = row?.element ?? child;
      element.style.order = String(index);
      element.classList.toggle('rn-row-off', row !== undefined && !row.paid && saved.hidden.includes(row.name));
      touched.push(element);
    }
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

  const open = () => {
    const list = h('ul', { class: 'rn-rows' });
    const parent = parentNow();
    const rows = parent ? findRows(parent) : [];
    const labels = new Map(rows.map((row) => [row.name, row.label ?? row.name]));
    let names = arrangeNames(
      rows.map((row) => row.name),
      saved.order,
    );
    const save = (next: Arrangement) => {
      saved = next;
      apply();
      void cell.set(next);
    };
    const move = (name: string, step: -1 | 1) => {
      const from = names.indexOf(name);
      names = names.with(from, names[from + step] as string).with(from + step, name);
      save({ ...saved, order: mergeOrder(names, saved.order) });
      draw();
      const moved = list.children[from + step] as HTMLElement;
      const buttons = moved.querySelectorAll<HTMLButtonElement>('.rn-square');
      (buttons[step === 1 ? 1 : 0]?.disabled ? buttons[step === 1 ? 0 : 1] : buttons[step === 1 ? 1 : 0])?.focus();
    };
    const arrow = (name: string, step: -1 | 1, off: boolean) => {
      const element = button({
        label: t(step === -1 ? 'moveUp' : 'moveDown', String(labels.get(name))),
        icon: step === -1 ? 'up' : 'chevron',
        kind: 'quiet',
        size: 'small',
        iconOnly: true,
        onClick: () => move(name, step),
      });
      element.disabled = off;
      return element;
    };
    const draw = () =>
      fill(
        list,
        names.map((name, index) => {
          const paid = rows.some((row) => row.name === name && row.paid);
          return h(
            'li',
            { class: 'rn-row' },
            h('div', { class: 'rn-row-text' }, h('strong', {}, labels.get(name)), paid && h('p', {}, t('rowPaid'))),
            arrow(name, -1, index === 0),
            arrow(name, 1, index === names.length - 1),
            !paid &&
              toggle(t('showRow', String(labels.get(name))), !saved.hidden.includes(name), (on) =>
                save({ ...saved, hidden: on ? saved.hidden.filter((other) => other !== name) : [...saved.hidden, name] }),
              ),
          );
        }),
      );
    draw();
    openDialog(
      title,
      [
        list,
        button({
          label: t('originalOrder'),
          size: 'small',
          onClick: () => {
            save({ order: [], hidden: [] });
            names = rows.map((row) => row.name);
            draw();
          },
        }),
      ],
      signal,
    );
  };

  signal.addEventListener('abort', clear);
  cell.onChange((next) => {
    saved = next;
    soon();
  }, signal);
  saved = await cell.get();
  return { soon, open };
}
