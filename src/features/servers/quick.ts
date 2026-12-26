import { h } from '../../core/dom.ts';
import { ago } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { type MenuItem, openMenu, toast } from '../../ui/overlays.ts';
import { experienceMeta } from '../experiences/meta.ts';
import { type Prefer, pickServer } from './pick.ts';
import { joinAndRemember } from './remember.ts';

const ICONS = { ping: 'signal', fewest: 'person', most: 'users' } as const;

export const quickJoin: Run<'quickJoin'> = async (context) => {
  const { api, vault, options, signal, place, first } = context;
  const { placeId, placeName } = await experienceMeta(context);
  const play = await first('#game-details-play-button-container');

  const go = async (prefer: Prefer) => {
    main.disabled = true;
    try {
      const server = await pickServer(api, placeId, prefer, signal);
      if (server) await joinAndRemember(vault, { placeId, serverId: server.id, name: placeName }, options.remember);
      else toast(t('noServers'), 'warning');
    } catch {
      if (!signal.aborted) toast(t('joinFailed'), 'warning');
    }
    main.disabled = false;
  };

  const label = t('joinOn', t(`join_${options.prefer}`));
  const main = button({ label, icon: ICONS[options.prefer], kind: 'bright', onClick: () => void go(options.prefer) });
  // Where Roblox makes this column narrow, the text is cut off.
  main.title = label;
  const more = button({
    label: t('moreWaysToJoin'),
    icon: 'chevron',
    kind: 'bright',
    iconOnly: true,
    onClick: () => void open(),
  });
  more.setAttribute('aria-haspopup', 'menu');
  const open = async () => {
    // Somebody who wants nothing remembered is not shown what is still saved.
    const last = options.remember ? (await vault.servers.get()).find((entry) => entry.placeId === placeId) : undefined;
    const items: MenuItem[] = (['ping', 'fewest', 'most'] as const).map((prefer) => ({
      label: t(`join_${prefer}`),
      detail: t(`joinAbout_${prefer}`),
      icon: ICONS[prefer],
      onSelect: () => void go(prefer),
    }));
    if (last) {
      items.push({
        label: t('joinLast'),
        detail: t('joinedAgo', ago(last.at)),
        icon: 'clock',
        onSelect: () => void joinAndRemember(vault, last, options.remember),
      });
    }
    openMenu(more, items, signal);
  };
  place(h('div', { class: 'rn rn-split' }, main, more), 'after', play);
};
