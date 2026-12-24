import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { openSettings } from '../../core/settings-page.ts';

/** An entry in the menu behind Roblox's gear, made from the same classes as the others. */
export const settingsLink: Run<'settingsLink'> = ({ each, place }) => {
  let done: () => void = () => undefined;
  each('#settings-popover-menu', (menu) => {
    // Roblox may build the menu again each time it opens. Let go of the old one.
    done();
    const link = h('button', { type: 'button', class: 'rbx-menu-item rn-menu-entry', onClick: openSettings }, t('page_ronoscez'));
    done = place(h('li', {}, link), 'append', menu);
  });
};
