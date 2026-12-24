import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { arranger, type Row } from '../../ui/arrange.ts';
import { button } from '../../ui/controls.ts';
import { isPaid } from './card.ts';

const TITLES = 'h2, h3, [data-testid="section-header"]';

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

/** Puts the rows of Home in your order and leaves out the ones you never use. */
export const homeRows: Run<'homeRows'> = async ({ vault, signal, each, place, first }) => {
  const anchor = await first('#HomeContainer');
  const { soon, open } = await arranger({
    cell: vault.rows,
    title: t('arrangeHome'),
    signal,
    parentNow: () => rowsParent(document.querySelector('#HomeContainer') ?? anchor) as HTMLElement,
    findRows,
  });
  // Roblox adds rows while the page is scrolled.
  each(`#HomeContainer :is(${TITLES})`, soon);
  place(
    h('div', { class: 'rn rn-arrange' }, button({ label: t('arrangeHome'), kind: 'quiet', size: 'small', onClick: open })),
    'prepend',
    anchor,
  );
};
