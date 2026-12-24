import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { openSettings } from '../../core/settings-page.ts';

/** An entry in the menu behind Roblox's gear. Roblox has two of these menus: a list of its own and a newer one. */
export const settingsLink: Run<'settingsLink'> = ({ each, place }) => {
  let done: () => void = () => undefined;
  const add = (entry: Element, menu: Element) => {
    // Roblox may build the menu again each time it opens. Let go of the old one.
    done();
    done = place(entry, 'append', menu);
  };
  const link = (props: Record<string, string>) =>
    h('button', { type: 'button', onClick: openSettings, ...props }, t('page_ronoscez'));

  each('#settings-popover-menu', (menu) => add(h('li', {}, link({ class: 'rbx-menu-item rn-menu-entry' })), menu));
  each('.nav-foundation-menu', (menu) => {
    // Robux and other things in the header have a menu of the same kind.
    if (menu.querySelector('a[href*="/my/account"]')) add(link({ class: 'rn rn-nav-entry', role: 'menuitem' }), menu);
  });
};
