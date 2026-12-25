import type { FeatureId } from '../catalog.ts';
import { h } from '../core/dom.ts';
import { t } from '../core/i18n.ts';
import type { Settings } from '../core/settings.ts';
import { button } from '../ui/controls.ts';
import { openDialog, toast } from '../ui/overlays.ts';

export const SOURCE = 'https://github.com/VoxDroid/RoNoscez';
export const PRIVACY = `${SOURCE}/blob/main/PRIVACY.md`;

/** What writes something down by itself, without being asked each time. */
const RECORDS: readonly [FeatureId, 'on' | 'remember'][] = [
  ['recentItems', 'on'],
  ['lastOnline', 'on'],
  ['serverBrowser', 'remember'],
  ['quickJoin', 'remember'],
];

/** Right after installing: what RoNoscez reads and keeps, and a way to say no to the second. */
export function welcome(settings: Settings, redraw: () => Promise<void>): void {
  const refuse = async () => {
    for (const [id, option] of RECORDS) await settings.set(id, option, false);
    await redraw();
    toast(t('welcomeRefused'));
  };
  const dialog = openDialog(
    t('welcome'),
    [
      h('p', { class: 'rn-lead' }, t('welcomeReads')),
      h('p', { class: 'rn-lead' }, t('welcomeKeeps')),
      h('p', {}, h('a', { href: PRIVACY, target: '_blank', rel: 'noopener' }, t('privacyPolicy'))),
      h(
        'div',
        { class: 'rn-toolbar' },
        button({ label: t('welcomeYes'), kind: 'primary', onClick: () => dialog.close() }),
        button({
          label: t('welcomeNo'),
          onClick: () => {
            dialog.close();
            void refuse();
          },
        }),
      ),
    ],
    new AbortController().signal,
  );
}
