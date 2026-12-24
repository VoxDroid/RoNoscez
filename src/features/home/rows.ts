import { fill, h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, toggle } from '../../ui/controls.ts';
import { openDialog } from '../../ui/overlays.ts';
import { isPaid } from './card.ts';

const TITLES = 'h2, h3, [data-testid="section-header"]';

export interface Row {
  /** The title without a count, such as "Friends" for "Friends (12)". */
  name: string;
  element: HTMLElement;
  paid: boolean;
}

export interface Arrangement {
  order: string[];
  hidden: string[];
}

function titlesIn(element: Element): Element[] {
  return [...element.querySelectorAll(TITLES)].filter((title) => !title.closest('.rn, li, a'));
}

/** The element whose children are the rows of Home, however deep Roblox puts it. */
export function rowsParent(home: Element): Element {
  let parent = home;
  while (true) {
    const filled = [...parent.children].filter((child) => titlesIn(child).length > 0);
    const only = filled[0];
    if (filled.length !== 1 || !only || titlesIn(only).length < 2) return parent;
    parent = only;
  }
}

export function findRows(parent: Element): Row[] {
  const rows = new Map<string, Row>();
  for (const element of parent.children) {
    const name = (titlesIn(element)[0]?.textContent ?? '').trim().replace(/\s*\([\d.,+]+\)$/, '');
    if (!name || rows.has(name)) continue;
    rows.set(name, {
      name,
      element: element as HTMLElement,
      paid: isPaid(element),
    });
  }
  return [...rows.values()];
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

/** Puts the rows of Home in your order and leaves out the ones you never use. */
export const homeRows: Run<'homeRows'> = async ({ vault, signal, each, place, first }) => {
  const anchor = await first('#HomeContainer');
  /** Looked up every time, because Roblox may have drawn the page again. */
  const parentNow = () => rowsParent(document.querySelector('#HomeContainer') ?? anchor) as HTMLElement;
  let saved: Arrangement = await vault.rows.get();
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
    const rows = findRows(parentNow());
    let names = arrangeNames(
      rows.map((row) => row.name),
      saved.order,
    );
    const save = (next: Arrangement) => {
      saved = next;
      apply();
      void vault.rows.set(next);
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
        label: t(step === -1 ? 'moveUp' : 'moveDown', name),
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
            h('div', { class: 'rn-row-text' }, h('strong', {}, name), paid && h('p', {}, t('rowPaid'))),
            arrow(name, -1, index === 0),
            arrow(name, 1, index === names.length - 1),
            !paid &&
              toggle(t('showRow', name), !saved.hidden.includes(name), (on) =>
                save({ ...saved, hidden: on ? saved.hidden.filter((other) => other !== name) : [...saved.hidden, name] }),
              ),
          );
        }),
      );
    draw();
    openDialog(
      t('arrangeHome'),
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
  // Roblox adds rows while the page is scrolled.
  each(`#HomeContainer :is(${TITLES})`, soon);
  vault.rows.onChange((next) => {
    saved = next;
    soon();
  }, signal);
  place(
    h('div', { class: 'rn rn-arrange' }, button({ label: t('arrangeHome'), kind: 'quiet', size: 'small', onClick: open })),
    'prepend',
    anchor,
  );
};
