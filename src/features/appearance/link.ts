import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { openSettings } from '../../core/settings-page.ts';

/** An entry in the menu behind Roblox's gear, made from the same classes as the others. */
export const settingsLink: Run<'settingsLink'> = ({ each, place }) => {
  each('#settings-popover-menu', (menu) => {
    const link = h('button', { type: 'button', class: 'rbx-menu-item rn-menu-entry', onClick: openSettings }, t('page_ronoscez'));
    place(h('li', {}, link), 'append', menu);
  });
};
