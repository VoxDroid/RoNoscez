import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import { direction } from '../../core/language.ts';
import { markRoot } from '../../core/root.ts';
import type { Run } from '../../core/runtime.ts';
import { footerParts } from '../../core/skeleton.ts';
import { button } from '../../ui/controls.ts';
import { slide } from '../../ui/motion.ts';

/** On the page, for the parts next to the menu. */
const FOLDED = 'data-rn-folded';
/** On the menu itself. Its many rules would otherwise make the browser look at every element of the page. */
const MENU = 'data-rn-menu';

/** Everything around an element inside of another one, and the element itself. */
export function around(element: Element, inside: Element): Element[] {
  const parts = [element];
  for (let at = element; at !== inside && at.parentElement; at = at.parentElement) {
    parts.push(...[...at.parentElement.children].filter((other) => other !== at));
  }
  return parts;
}

/** What has to move with the edge of the menu. */
function parts(): Element[] {
  const main = document.querySelector('#container-main');
  // This list stays in place while the page scrolls, which it only can while nothing around it moves.
  const list = main?.querySelector('.groups-list-sidebar');
  return [...(main ? (list ? around(list, main) : [main]) : []), ...footerParts()];
}

/**
 * Folds Roblox's menu on the left to its icons. The menu itself is not laid out
 * again, it is only shown up to a line.
 */
export const sideBar: Run<'sideBar'> = async ({ vault, options, signal, each, place, first }) => {
  // Roblox leaves its menu on the left on Arabic pages, but turns it around inside: its icons are not at the edge there.
  if (direction(document.documentElement.lang) === 'rtl') return;
  let folded = false;
  const markFolded = markRoot(FOLDED, () => (folded ? '' : null), signal);
  const toggle = button({ label: t('foldMenu'), icon: 'sidebar', kind: 'quiet', iconOnly: true, onClick: () => press() });

  /**
   * Roblox counts again how many tiles fit when the window changes, and only then. It can wait until the page has its
   * new marks and everything moves.
   */
  const recount = () => requestAnimationFrame(() => setTimeout(() => dispatchEvent(new Event('resize'))));
  const show = () => {
    markFolded();
    for (const menu of document.querySelectorAll('.left-nav'))
      menu.setAttribute(MENU, folded ? (options.peek ? 'peek' : 'folded') : 'open');
    toggle.setAttribute('aria-expanded', String(!folded));
  };
  const change = (next: boolean) => {
    if (next === folded) return;
    folded = next;
    slide(parts(), show);
    recount();
  };
  const press = () => {
    change(!folded);
    const now = folded;
    void vault.view.update((view) => ({ ...view, folded: now }));
  };

  vault.view.onChange((view) => change(view.folded), signal);
  signal.addEventListener('abort', () => {
    for (const menu of document.querySelectorAll('.left-nav')) menu.removeAttribute(MENU);
    if (folded) recount();
  });
  folded = (await vault.view.get()).folded;
  if (signal.aborted) return;
  each('.left-nav', show);
  show();
  // Turned on while the page is open, with a folded menu. While a page loads, Roblox has not counted yet.
  if (folded && document.readyState === 'complete') recount();
  each('#header .rbx-navbar-header .navbar-header', async (logo) => {
    // Roblox has this menu only for people who are signed in. Some pages say who that is, and there is no need to wait.
    if (!currentUser()) await first('.left-nav');
    place(h('span', { class: 'rn rn-fold' }, toggle), 'before', logo);
  });
};
