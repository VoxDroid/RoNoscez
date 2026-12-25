import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { arranger, type Row } from '../../ui/arrange.ts';
import { icon } from '../../ui/icons.ts';

const LIST = '.left-nav nav > ul';
const OWN = '.rn-arrange-menu';
/** The entries with this in them, without the one of RoNoscez. */
const entriesWith = (list: Element, what: string) =>
  ([...list.children] as HTMLElement[]).filter((entry) => !entry.matches(OWN) && entry.querySelector(what));
/** The icon of an entry. Below those with one, Roblox can have a picture of something that is going on. */
const ICON = ':is(a, button) > .size-1000';

/** Where an entry leads. Its text is in the language of the page, and that may change. */
function targetOf(entry: Element): string | undefined {
  const link = entry.querySelector('a');
  return link ? new URL(link.href, location.origin).pathname : entry.querySelector('button')?.textContent?.trim();
}

/** The entries of Roblox's menu, without the one at the top that is about yourself. */
export function findEntries(list: Element): Row[] {
  const rows = new Map<string, Row>();
  for (const element of list.children) {
    const name = targetOf(element);
    if (!name || rows.has(name) || element.matches(OWN) || element.querySelector('.size-1800')) continue;
    const text = element.querySelector('.text-truncate-end')?.textContent || element.querySelector('img')?.alt;
    rows.set(name, { name, label: text || name, element: element as HTMLElement, paid: false });
  }
  return [...rows.values()];
}

/** One more entry, made of the same parts as the one that it stands under, so that it looks and folds like all of them. */
function entryLike(model: Element, label: string, onClick: () => void): HTMLElement {
  const link = model.firstElementChild as Element;
  const part = (selector: string) => link.querySelector(`:scope > ${selector}`);
  return h(
    'li',
    { class: 'rn-arrange-menu' },
    h(
      'button',
      { type: 'button', class: link.className, onClick },
      part('[role="presentation"]')?.cloneNode(true),
      h('span', { class: part('.size-1000')?.className ?? false }, icon('arrange', 26)),
      h('span', { class: part('.text-truncate-end')?.className ?? false }, label),
    ),
  );
}

/** Puts the entries of the menu in your order and leaves out the ones you never use. */
export const menuEntries: Run<'menuEntries'> = async ({ vault, signal, each, place }) => {
  /** The entry for this one stays the last of those with an icon, however they are arranged. */
  const settle = () => {
    for (const list of document.querySelectorAll(LIST)) {
      const own = list.querySelector<HTMLElement>(`:scope > ${OWN}`);
      if (own) own.style.order = String(Math.max(0, ...entriesWith(list, ICON).map((entry) => Number(entry.style.order))));
    }
  };
  const { soon, open } = await arranger({
    cell: vault.menu,
    title: t('arrangeMenu'),
    signal,
    parentNow: () => document.querySelector<HTMLElement>(LIST),
    findRows: findEntries,
    applied: settle,
  });
  if (signal.aborted) return;
  each(`${LIST} > li`, soon);
  each(LIST, (list) => {
    // Roblox may come to draw its icons in another way.
    const model = entriesWith(list, ICON).at(-1) ?? entriesWith(list, 'a, button').at(-1);
    if (model) place(entryLike(model, t('arrangeMenu'), open), 'after', model);
  });
};
