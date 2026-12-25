import type { FeatureId } from '../../catalog.ts';
import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Context, Run } from '../../core/runtime.ts';
import { openSettings } from '../../core/settings-page.ts';

/** Adds an entry to the menu behind Roblox's gear. Roblox has two of these menus: a list of its own and a newer one. */
export function gearEntry({ each, place }: Pick<Context<FeatureId>, 'each' | 'place'>, label: string, onClick: () => void): void {
  let done: () => void = () => undefined;
  const add = (entry: Element, menu: Element) => {
    // Roblox may build the menu again each time it opens. Let go of the old one.
    done();
    done = place(entry, 'append', menu);
  };
  const link = (props: Record<string, string>) => h('button', { type: 'button', onClick, ...props }, label);

  each('#settings-popover-menu', (menu) => add(h('li', {}, link({ class: 'rbx-menu-item rn-menu-entry' })), menu));
  each('.nav-foundation-menu', (menu) => {
    // Robux and other things in the header have a menu of the same kind.
    if (menu.querySelector('a[href*="/my/account"]')) add(link({ class: 'rn rn-nav-entry', role: 'menuitem' }), menu);
  });
}

export const settingsLink: Run<'settingsLink'> = (context) => gearEntry(context, t('page_ronoscez'), openSettings);
