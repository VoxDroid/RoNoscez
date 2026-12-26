import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { duration } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { isPaid } from './card.ts';

/** On the cards of experiences: how long you played them this week, for the ones that Roblox counts. */
export const weekPlayed: Run<'weekPlayed'> = async ({ api, signal, each, place, first }) => {
  await first('body');
  if (!currentUser()) return;
  // Roblox says it for the twenty that were played the most. About the others nothing is known, so nothing is said.
  const week = await api.users.week(signal).catch(() => new Map<number, number>());
  if (signal.aborted || week.size === 0) return;
  each('a.game-card-link .game-card-info', (info) => {
    const link = info.closest('a') as HTMLAnchorElement;
    const universe = Number(new URLSearchParams(link.search).get('universeId') ?? link.id);
    const minutes = week.get(universe) ?? 0;
    // Under each other there can be two of these in one card.
    if (minutes <= 0 || isPaid(link) || link.querySelector('.rn-week')) return;
    place(h('span', { class: 'rn rn-week', title: t('yourWeek') }, t('thisWeek', duration(minutes))), 'after', info);
  });
};
