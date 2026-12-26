import { type Child, h } from '../core/dom.ts';
import { t } from '../core/i18n.ts';
import { button } from './controls.ts';
import { type IconName, icon } from './icons.ts';
import { gone, leave } from './motion.ts';

let titles = 0;

/**
 * A modal on the browser's own <dialog>: focus stays inside, Escape closes it
 * and focus goes back to where it came from, all without extra code.
 */
export function openDialog(title: string, body: Child, signal: AbortSignal, className = ''): HTMLDialogElement {
  // Windows can be on top of each other.
  const id = `rn-dialog-title-${++titles}`;
  const dialog = h(
    'dialog',
    { class: `rn rn-dialog ${className}`, 'aria-labelledby': id },
    h(
      'header',
      {},
      h('h2', { id }, title),
      button({ label: t('close'), icon: 'close', kind: 'quiet', iconOnly: true, onClick: () => dialog.close() }),
    ),
    h('div', { class: 'rn-dialog-body' }, body),
  );
  closeOnBackdrop(dialog);
  showModal(dialog, signal);
  dialog.querySelector<HTMLElement>('.rn-dialog-body input')?.focus();
  return dialog;
}

export function showModal(dialog: HTMLDialogElement, signal: AbortSignal): void {
  if (signal.aborted) return;
  const stop = () => dialog.close();
  signal.addEventListener('abort', stop, { once: true });
  dialog.addEventListener('close', () => {
    signal.removeEventListener('abort', stop);
    gone(dialog);
  });
  // A tip of Roblox that is open takes the Escape key for itself, and the browser then leaves the dialog open.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && event.defaultPrevented) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
}

/** A press that starts on the backdrop closes; one that ends there does not. */
export function closeOnBackdrop(dialog: HTMLDialogElement): void {
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

export interface MenuItem {
  label: string;
  detail?: string;
  icon?: IconName;
  /** For the name of a person, or what one calls them, which streamer mode covers. */
  about?: 'person';
  onSelect: () => void;
}

const openMenus = new WeakMap<HTMLElement, () => void>();

/** A menu under a button, with arrow keys, Home, End and Escape. Asking again closes it. */
export function openMenu(anchor: HTMLElement, items: readonly MenuItem[], signal: AbortSignal): void {
  const shown = openMenus.get(anchor);
  if (shown) {
    shown();
    return;
  }
  if (signal.aborted) return;
  const done = new AbortController();
  const scope = { signal: AbortSignal.any([signal, done.signal]) };
  const close = (refocus: boolean) => {
    done.abort();
    if (refocus) anchor.focus();
  };
  const entries = items.map((item) =>
    h(
      'button',
      {
        type: 'button',
        class: item.about === 'person' && 'rn-about-person',
        role: 'menuitem',
        tabindex: -1,
        onClick: () => {
          close(true);
          item.onSelect();
        },
      },
      item.icon && icon(item.icon),
      h('span', {}, item.label, item.detail && h('small', {}, item.detail)),
    ),
  );
  const menu = h(
    'div',
    { class: 'rn rn-menu', role: 'menu', 'aria-label': anchor.getAttribute('aria-label') ?? anchor.textContent },
    entries,
  );

  scope.signal.addEventListener('abort', () => {
    leave(menu);
    openMenus.delete(anchor);
    anchor.setAttribute('aria-expanded', 'false');
  });
  menu.addEventListener('keydown', (event) => {
    const index = entries.indexOf(document.activeElement as HTMLButtonElement);
    const last = entries.length - 1;
    const target = { ArrowDown: index === last ? 0 : index + 1, ArrowUp: index <= 0 ? last : index - 1, Home: 0, End: last }[
      event.key
    ];
    if (target !== undefined) entries[target]?.focus();
    else if (event.key === 'Escape' || event.key === 'Tab') close(true);
    else return;
    if (event.key !== 'Tab') event.preventDefault();
    event.stopPropagation();
  });
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!menu.contains(event.target as Node) && !anchor.contains(event.target as Node)) close(false);
    },
    { ...scope, capture: true },
  );
  addEventListener(
    'scroll',
    (event) => {
      // Only when the button moves away. Roblox has carousels that scroll by themselves.
      if ((event.target as Node).contains(anchor)) close(false);
    },
    { ...scope, passive: true, capture: true },
  );
  addEventListener('resize', () => close(false), scope);

  openMenus.set(anchor, () => close(true));
  anchor.setAttribute('aria-expanded', 'true');
  (anchor.closest('dialog') ?? document.body).append(menu);
  putNear(menu, anchor);
  entries[0]?.focus({ preventScroll: true });
}

/** About as tall as a window about a link gets when all answers are there. */
const TALL = 360;

/**
 * Places a floating element under its anchor, or above when there is no room or when that is asked for. With `aside`,
 * it keeps off what is under the anchor: it goes above, or beside it on the side where lines begin. Only when there is
 * room for neither it goes under it, from the edge where lines begin.
 */
export function putNear(floating: HTMLElement, anchor: Element, gap = 4, above = false, aside = false): void {
  const edge = 8;
  const at = anchor.getBoundingClientRect();
  const { width, height } = floating.getBoundingClientRect();
  const under = at.bottom + gap;
  const over = at.top - gap - height;
  let top = over > edge && (above || under + height > innerHeight - edge) ? over : under;
  // Keeping off the page goes by where its lines begin. Ours can run the other way, as in Arabic on a page that does not.
  const rtl = getComputedStyle(aside ? anchor : floating).direction === 'rtl';
  let start = rtl ? at.right - width : at.left;
  // Without the scroll bar, which would lie on top of it.
  const { clientWidth } = document.documentElement;
  if (aside) {
    const beside = rtl ? at.right + gap : at.left - gap - width;
    // With little room above, it goes beside at once, so that it does not jump there while the answers come.
    const roomy = at.top - gap - Math.max(height, TALL) > edge;
    if (!roomy && beside >= edge && beside + width <= clientWidth - edge) [top, start] = [at.top, beside];
    else if (over > edge) top = over;
    // From the edge, it leaves free what stands below the link and further on, such as Buy on a narrow page.
    else [top, start] = [under, rtl ? clientWidth - width - edge : edge];
  }
  const left = Math.max(edge, Math.min(start, clientWidth - width - edge));
  // Where there is room on neither side, all of it is still in the window.
  const inside = Math.max(edge, Math.min(top, innerHeight - height - edge));
  floating.style.top = `${Math.round(inside)}px`;
  floating.style.left = `${Math.round(left)}px`;
}

let current: HTMLElement | null = null;

/** Something else that somebody may want right after that. */
interface More {
  label: string;
  onClick: () => void;
}

/**
 * One short message at the bottom of the screen, maybe with a way back. A new one replaces the old, and what it
 * returns takes it away sooner. `about` is for the name of a person, which streamer mode covers.
 */
export function toast(
  message: string,
  name: IconName = 'check',
  undo?: () => void,
  about?: 'person',
  more?: More | false | null,
): () => void {
  current?.remove();
  const act = (label: string, onClick: () => void) =>
    button({
      label,
      kind: 'quiet',
      size: 'small',
      onClick: () => {
        leave(note);
        onClick();
      },
    });
  const note: HTMLElement = h(
    'div',
    { class: `rn rn-toast${about ? ' rn-about-person' : ''}` },
    icon(name),
    h('span', {}, message),
    (more || undo) && h('div', {}, more && act(more.label, more.onClick), undo && act(t('undo'), undo)),
  );
  current = note;
  const host = putOnTop(note);
  // What can be pressed needs time to be read and decided about.
  setTimeout(() => leave(note), undo || more ? 8000 : 3200);
  announce(host, message);
  return () => note.remove();
}

/**
 * Into the window on top, which is the last one that was opened: under it, nobody could read or press the message.
 * When that window is closed, the message goes on to the next one, and its way back with it.
 */
function putOnTop(note: HTMLElement): Element {
  const host = [...document.querySelectorAll('dialog.rn[open]')].at(-1) ?? document.body;
  host.append(note);
  if (host !== document.body) host.addEventListener('close', () => host.contains(note) && putOnTop(note), { once: true });
  return host;
}

/** Screen readers only notice a change in a region that was there before. */
function announce(host: Element, message: string): void {
  let region = host.querySelector(':scope > .rn-live');
  if (!region) {
    region = h('div', { class: 'rn rn-live rn-hidden', role: 'status' });
    host.append(region);
  }
  const live = region;
  live.textContent = '';
  setTimeout(() => {
    live.textContent = message;
  }, 100);
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('copied'));
  } catch {
    toast(t('copyFailed'), 'warning');
  }
}
