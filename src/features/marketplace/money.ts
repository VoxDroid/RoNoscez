import { type Child, h } from '../../core/dom.ts';
import { full, monthOf } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Where } from '../../core/watch.ts';

type Place = (node: Element, where: Where, anchor: Element) => () => void;

type Tab = 'overview' | 'transactions' | 'spending';

function build(): HTMLElement {
  const root = h('div', { class: 'rn rn-money', 'data-view': 'overview' }, h('div', { class: 'rn-tabs', role: 'tablist' }));
  root.addEventListener('keydown', (event) => {
    const tabs = [...root.querySelectorAll<HTMLElement>('[role=tab]')];
    const at = tabs.indexOf(event.target as HTMLElement);
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    // With a key held down, the arrows belong to the browser: Alt and left goes back.
    if (at < 0 || !step || !event.isTrusted || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = tabs.at((at + step) % tabs.length) as HTMLElement;
    event.preventDefault();
    next.focus();
    show(root, next.dataset['tab'] as Tab);
  });
  return root;
}

function show(root: HTMLElement, tab: Tab): void {
  root.dataset['view'] = tab;
  for (const button of root.querySelectorAll<HTMLElement>('[role=tab]')) {
    const chosen = button.dataset['tab'] === tab;
    button.setAttribute('aria-selected', String(chosen));
    button.tabIndex = chosen ? 0 : -1;
  }
  for (const view of root.querySelectorAll<HTMLElement>('.rn-view')) view.hidden = view.dataset['tab'] !== tab;
  root.dispatchEvent(new CustomEvent('ronoscez:tab', { detail: tab }));
}

/**
 * A tab next to what Roblox shows on the page of your transactions. Each view
 * has the whole page to itself: the style sheet hides Roblox's part while
 * another one is open. `opened` runs the first time that somebody looks.
 */
export function moneyTab(
  place: Place,
  anchor: Element,
  signal: AbortSignal,
  { tab, label, opened }: { tab: Exclude<Tab, 'overview'>; label: string; opened: () => void },
): HTMLElement {
  const root = anchor.parentElement?.querySelector<HTMLElement>(':scope > .rn-money') ?? build();
  const list = root.querySelector('.rn-tabs') as HTMLElement;
  const button = (name: Tab, text: string) =>
    h('button', { type: 'button', role: 'tab', class: 'rn-tab', 'data-tab': name, onClick: () => show(root, name) }, text);
  if (!list.firstChild) list.append(button('overview', t('overview')));
  const view = h('div', { class: 'rn-view', role: 'tabpanel', 'aria-label': label, 'data-tab': tab });
  place(root, 'after', anchor);
  // The list of everything comes before what it adds up to, whichever of the two features is there first.
  if (tab === 'transactions') place(button(tab, label), 'after', list.firstChild as Element);
  else place(button(tab, label), 'append', list);
  place(view, 'append', root);
  let known = false;
  const listen = (event: Event) => {
    if (known || (event as CustomEvent<Tab>).detail !== tab) return;
    known = true;
    opened();
  };
  root.addEventListener('ronoscez:tab', listen);
  signal.addEventListener('abort', () => {
    root.removeEventListener('ronoscez:tab', listen);
    // The tabs are shared. Leaving takes them out of the page, also while the other feature still has one.
    if (root.querySelector('.rn-view')) anchor.after(root);
    if (root.dataset['view'] === tab) show(root, 'overview');
  });
  show(root, root.dataset['view'] as Tab);
  return view;
}

/**
 * The first `limit` lines, under the month that they belong to. Every month has
 * its sum, also of the lines that are not shown yet. They have to be in the
 * order of their dates. With `unread` there are older ones, maybe also of the last
 * month.
 */
export function byMonth<T>(
  list: readonly T[],
  limit: number,
  at: (entry: T) => number,
  sum: (entries: readonly T[]) => Child,
  line: (entry: T) => Child,
  unread = false,
): HTMLElement[] {
  const months: { month: number; time: number; from: number; entries: T[] }[] = [];
  let last: (typeof months)[number] | undefined;
  for (const [index, entry] of list.entries()) {
    // Told apart by numbers: writing out a name for each of thousands of lines takes seconds.
    const time = at(entry);
    const date = new Date(time);
    const month = date.getFullYear() * 12 + date.getMonth();
    if (last?.month === month) last.entries.push(entry);
    else if (index < limit) {
      last = { month, time, from: index, entries: [entry] };
      months.push(last);
    } else break;
  }
  /** The month that goes on in what was not read. */
  const open = unread && last?.entries.at(-1) === list.at(-1) ? last : null;
  return months.map((month) => {
    const { time, from, entries } = month;
    return h(
      'section',
      { class: 'rn-month' },
      h(
        'header',
        {},
        h('h3', {}, monthOf(time)),
        h('small', {}, `${full(entries.length)}${month === open ? '+' : ''}`),
        sum(entries),
        month === open && '+',
      ),
      h(
        'ul',
        { class: 'rn-rows' },
        entries.slice(0, limit - from).map((entry) => h('li', {}, line(entry))),
      ),
    );
  });
}
