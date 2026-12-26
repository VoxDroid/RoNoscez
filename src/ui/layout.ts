import { type Child, fill, h } from '../core/dom.ts';
import { full } from '../core/format.ts';
import { ApiError } from '../core/http.ts';
import { language, type MessageKey, t } from '../core/i18n.ts';
import { button } from './controls.ts';
import { eye } from './eye.ts';
import { type IconName, icon } from './icons.ts';

export interface Panel {
  root: HTMLElement;
  body: HTMLElement;
  /** Room for buttons at the end of the heading. */
  actions: HTMLElement;
  /** The small text after the heading. */
  detail: HTMLElement;
}

/** A titled part of a page, spaced like the ones Roblox makes. */
export function panel(title: string, id: string): Panel {
  const heading = `rn-${id}-title`;
  const body = h('div', { class: 'rn-panel-body' });
  const actions = h('div', { class: 'rn-panel-actions' });
  const detail = h('span', { class: 'rn-panel-detail' });
  const root = h(
    'section',
    { class: `rn rn-panel rn-${id}`, 'aria-labelledby': heading },
    h('header', { class: 'rn-panel-header' }, h('h2', { id: heading }, title), detail, actions),
    body,
  );
  return { root, body, actions, detail };
}

/** About as many letters as fit into a third of a small window. */
const LONG = 13;

export interface Fact {
  label: string;
  value: Child;
  /** A longer version of the value, shown while hovering. */
  hint?: string | undefined;
  icon?: IconName;
}

export function fact({ label, value, hint, icon: name }: Fact): HTMLElement {
  // Words that do not fit next to two others in a small window get the room of two.
  const amount =
    value instanceof HTMLElement
      ? (value.dataset['amount'] ?? value.querySelector<HTMLElement>('[data-amount]')?.dataset['amount'])
      : undefined;
  // Figures are wider than most letters, and an amount has a coin before it.
  const long = amount === undefined ? typeof value === 'string' && value.length > LONG : full(Number(amount)).length > 9;
  // The number of an experience or an item is copied by eye too, so it never breaks.
  const number = value instanceof HTMLButtonElement && value.textContent.length > 10;
  return h(
    'div',
    { class: `rn-fact${long ? ' rn-long' : ''}${number ? ' rn-number' : ''}`, title: hint },
    h('dt', {}, name && icon(name, 16), label),
    h('dd', {}, value),
  );
}

export function facts(...entries: (Fact | null)[]): HTMLElement {
  return h(
    'dl',
    // The browser breaks long words by the rules of their language.
    { class: 'rn-facts', lang: language() },
    entries.map((entry) => entry && fact(entry)),
  );
}

export function pill(text: Child, name?: IconName, hint?: string): HTMLElement {
  return h('span', { class: 'rn-pill', title: hint }, name && icon(name, 16), text);
}

/** Grey shapes in place of content that is on its way. */
export function skeleton(lines: number, shape: 'row' | 'tile' = 'row'): HTMLElement {
  return h(
    'div',
    { class: `rn-skeleton rn-skeleton-${shape}`, role: 'status', 'aria-label': t('loading') },
    Array.from({ length: lines }, () => h('span')),
  );
}

/** Nothing to see here, so the eye is nearly closed. */
export function empty(text: string, name?: IconName): HTMLElement {
  return h('div', { class: 'rn-empty' }, name ? icon(name, 28) : eye(0, 40), h('p', {}, text));
}

/** Says what went wrong in plain words, with a way to try again when it can help. */
export function failure(error: unknown, retry?: () => void): HTMLElement {
  const kind = error instanceof ApiError ? error.kind : 'server';
  const canHelp = kind === 'network' || kind === 'busy' || kind === 'server';
  return h(
    'div',
    { class: 'rn-empty', role: 'alert' },
    icon('warning', 28),
    h('p', {}, t(`error_${kind}` satisfies MessageKey)),
    canHelp && retry && button({ label: t('tryAgain'), icon: 'refresh', size: 'small', onClick: retry }),
  );
}

export interface LoadOptions<T> {
  into: Element;
  signal: AbortSignal;
  load: () => Promise<T>;
  show: (value: T) => Child;
  waiting?: () => Child;
}

/** The latest load of each element, so that a slow older one cannot replace it. */
const latest = new WeakMap<Element, object>();

/**
 * Loads something into an element and takes care of the whole journey: a
 * placeholder first, then the content, or a message with a retry button.
 */
export async function loadInto<T>(options: LoadOptions<T>): Promise<void> {
  const { into, signal, load, show, waiting = () => skeleton(3) } = options;
  const turn = {};
  latest.set(into, turn);
  const current = () => !signal.aborted && latest.get(into) === turn;
  fill(into, waiting());
  into.setAttribute('aria-busy', 'true');
  try {
    const value = await load();
    if (current()) fill(into, show(value));
  } catch (error) {
    if (current())
      fill(
        into,
        failure(error, () => void loadInto(options)),
      );
  }
  if (latest.get(into) === turn) into.removeAttribute('aria-busy');
}

/**
 * Shows a long list in steps, so that a page never builds thousands of rows. `start` is for a list that is drawn
 * again, and had more of it open than one step.
 */
export function moreList<T>(
  entries: readonly T[],
  row: (entry: T) => HTMLElement,
  step: number,
  className: string,
  start = step,
): HTMLElement {
  const list = h('ul', { class: className });
  let shown = 0;
  const more = button({ label: t('showMore'), onClick: () => grow(step) });
  more.classList.add('rn-wide');
  const root = h('div', {}, list, more);
  const tiles = list.classList.contains('rn-tiles');
  const add = (count: number) => {
    const next = entries.slice(shown, shown + count).map((entry) => h('li', {}, row(entry)));
    shown += next.length;
    list.append(...next);
    if (shown >= entries.length) more.remove();
  };
  /**
   * While there is more to come, tiles stand in full lines, so that the list does not look as if it ended. There is
   * always a line more than `seen` tiles: a line that is too short for that is filled up.
   */
  const wholeLines = (seen: number) => {
    const tracks = getComputedStyle(list).gridTemplateColumns;
    // Out of the page or out of sight, there are no columns to count.
    if (!tracks.endsWith('px')) return;
    const columns = tracks.split(' ').length;
    add(seen + columns - shown);
    const whole = more.parentNode ? shown - (shown % columns) : shown;
    // A tile that goes out of sight would take the keyboard with it.
    if ([...list.children].slice(whole).some((item) => item.contains(document.activeElement)))
      more.focus({ preventScroll: true });
    for (const [index, item] of [...list.children].entries()) (item as HTMLElement).hidden = index >= whole;
  };
  const grow = (count: number) => {
    const seen = [...list.children].filter((item) => !(item as HTMLElement).hidden).length;
    add(count);
    if (tiles) wholeLines(seen);
    // Keyboard users carry on at the first new row instead of losing their place.
    if (seen > 0) list.children[seen]?.querySelector<HTMLElement>('a, button')?.focus();
  };
  grow(start);
  // The button is as wide as the list, and hiding tiles does not change it. The number in a line follows the width.
  if (tiles && more.parentNode) new ResizeObserver(() => wholeLines(0)).observe(more);
  return root;
}
