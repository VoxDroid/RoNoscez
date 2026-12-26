import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { duration } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { isPaid } from './card.ts';

const PICTURES = 'a.game-card-link :is(.game-card-thumb-container, .featured-game-icon-container)';

/** On the cards of experiences: how long you played them this week, for the ones that Roblox counts. */
export const weekPlayed: Run<'weekPlayed'> = async ({ api, signal, each, place, first }) => {
  await first('body');
  if (!currentUser()) return;
  // Roblox says it for the twenty that were played the most. About the others nothing is known, so nothing is said.
  const week = await api.users.week(signal).catch(() => new Map<number, number>());
  if (signal.aborted || week.size === 0) return;
  each(PICTURES, (thumb) => {
    const link = thumb.closest('a') as HTMLAnchorElement;
    // Our own cards say it in another way, because Roblox may have one with the same id further down.
    const universe = Number(link.dataset['universe'] ?? new URLSearchParams(link.search).get('universeId') ?? link.id);
    const minutes = week.get(universe) ?? 0;
    if (minutes <= 0 || isPaid(link)) return;
    const text = t('thisWeek', duration(minutes));
    place(h('span', { class: 'rn rn-week', title: text }, text), 'append', thumb);
  });
};
