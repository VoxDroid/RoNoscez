import { h } from '../core/dom.ts';
import { t } from '../core/i18n.ts';
import { RECORDS } from '../core/records.ts';
import type { Settings } from '../core/settings.ts';
import { button } from '../ui/controls.ts';
import { eye } from '../ui/eye.ts';
import { showModal, toast } from '../ui/overlays.ts';

export const SOURCE = 'https://github.com/VoxDroid/RoNoscez';
export const PRIVACY = `${SOURCE}/blob/main/PRIVACY.md`;

/** Right after installing: what RoNoscez reads and keeps, and a way to say no to the second. */
export function welcome(settings: Settings, redraw: () => Promise<void>): void {
  const refuse = async () => {
    for (const [id, option] of RECORDS) await settings.set(id, option, false);
    await redraw();
    toast(t('welcomeRefused'));
  };
  const dialog = h(
    'dialog',
    { class: 'rn welcome', 'aria-labelledby': 'welcome' },
    h('div', { class: 'welcome-eye' }, eye(2, 220)),
    h(
      'div',
      { class: 'welcome-words' },
      h('h2', { id: 'welcome' }, t('welcome')),
      h('p', {}, t('welcomeReads')),
      h('p', {}, t('welcomeKeeps')),
      h(
        'div',
        { class: 'welcome-choice' },
        button({ label: t('welcomeYes'), kind: 'bright', onClick: () => dialog.close() }),
        button({
          label: t('welcomeNo'),
          onClick: () => {
            dialog.close();
            void refuse();
          },
        }),
      ),
      h('a', { href: PRIVACY, target: '_blank', rel: 'noopener' }, t('privacyPolicy')),
    ),
  );
  // It was asked. When the page starts over, for another language, it does not ask again.
  dialog.addEventListener('close', () => history.replaceState(null, '', location.pathname + location.hash));
  showModal(dialog, new AbortController().signal);
}
