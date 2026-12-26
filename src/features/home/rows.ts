import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { arranger, piecesIn, type Row } from '../../ui/arrange.ts';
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

/** The words of an element, piece by piece: a title, and what is written below it. */
function piecesOf(element: Element): string[] {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const pieces: string[] = [];
  while (walker.nextNode()) pieces.push((walker.currentNode.nodeValue as string).trim());
  return pieces.filter(Boolean);
}

const withoutCount = (text: string) => text.trim().replace(/\s*\([\d.,+]+\)$/, '');

export function findRows(parent: Element): Row[] {
  const rows = new Map<string, Row>();
  const picturesIn = (element: Element) => () =>
    [...element.querySelectorAll<HTMLImageElement>('img[src^="https:"]')].slice(0, 3).map((image) => image.src);
  for (const element of piecesIn(parent)) {
    const own = element.dataset['rnRow'];
    if (own) {
      const label = String(element.querySelector('h2')?.textContent);
      rows.set(own, { name: own, label, pictures: picturesIn(element), element, paid: false });
      continue;
    }
    const title = titlesIn(element)[0];
    const name = title && withoutCount(title.textContent);
    if (!name) continue;
    const before = rows.get(name);
    if (before) {
      // Roblox shows the first two lines of a long row, and the rest of it below everything else. It is one row, and
      // because it has no end, the others are easier to reach above it.
      rows.delete(name);
      rows.set(name, {
        ...before,
        element,
        also: [...(before.also ?? []), before.element],
        paid: before.paid || isPaid(element),
      });
      continue;
    }
    const [label = name, ...rest] = piecesOf(title).map(withoutCount).filter(Boolean);
    rows.set(name, {
      name,
      label,
      about: rest.join(' '),
      pictures: picturesIn(element),
      element,
      paid: isPaid(element),
    });
  }
  return [...rows.values()];
}

/** Puts the rows of Home in your order and leaves out the ones you never use. */
export const homeRows: Run<'homeRows'> = async ({ vault, isOn, signal, each, place, first }) => {
  const anchor = await first('#HomeContainer');
  const { soon, open } = await arranger({
    cell: vault.rows,
    title: t('arrangeHome'),
    signal,
    parentNow: () => rowsParent(document.querySelector('#HomeContainer') ?? anchor) as HTMLElement,
    // Whoever hides ads anyway can leave out the rows that have some, too.
    findRows: (parent) => findRows(parent).map((row) => ({ ...row, paid: row.paid && !isOn('hideAds') })),
  });
  soon();
  // A row with a paid place is left out only as long as ads are.
  vault.settings.onChange(soon, signal);
  // Roblox adds rows while the page is scrolled.
  each(`#HomeContainer :is(${TITLES})`, soon);
  place(
    h('div', { class: 'rn rn-arrange' }, button({ label: t('arrangeHome'), kind: 'quiet', size: 'small', onClick: open })),
    'prepend',
    anchor,
  );
};
