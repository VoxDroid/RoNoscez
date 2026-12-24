import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { arranger, type Row } from '../../ui/arrange.ts';
import { button } from '../../ui/controls.ts';

const LIST = '.left-nav nav > ul';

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
    if (!name || rows.has(name) || element.querySelector('.size-1800')) continue;
    const text = element.querySelector('.text-truncate-end')?.textContent || element.querySelector('img')?.alt;
    rows.set(name, { name, label: text || name, element: element as HTMLElement, paid: false });
  }
  return [...rows.values()];
}

/** Puts the entries of the menu in your order and leaves out the ones you never use. */
export const menuEntries: Run<'menuEntries'> = async ({ vault, signal, each, place }) => {
  const { soon, open } = await arranger({
    cell: vault.menu,
    title: t('arrangeMenu'),
    signal,
    parentNow: () => document.querySelector<HTMLElement>(LIST),
    findRows: findEntries,
  });
  if (signal.aborted) return;
  each(`${LIST} > li`, soon);
  each(LIST, (list) => {
    const arrange = button({ label: t('arrangeMenu'), kind: 'quiet', size: 'small', onClick: open });
    place(h('div', { class: 'rn rn-arrange-menu' }, arrange), 'after', list);
  });
};
