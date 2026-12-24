import { currentUser } from '../../api/users.ts';
import { ago, day, full, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { facts, loadInto, panel } from '../../ui/layout.ts';
import { winRate } from './badges.ts';

/** How rare a badge is, and when you won it, on its own page. */
export const badgeFacts: Run<'badgeFacts'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const anchor = await first('#item-container .top-section');
  const me = currentUser();
  const { root, body } = panel(t('badgeDetails'), 'badge-facts');
  place(root, 'after', anchor);
  await loadInto({
    into: body,
    signal,
    load: async () => {
      const [badge, won] = await Promise.all([
        api.experiences.badge(id, signal),
        me ? api.experiences.badgeDates(me, [id], signal).then((dates) => dates.get(id) ?? null) : null,
      ]);
      return { badge, won };
    },
    show: ({ badge: { created, enabled, statistics }, won }) =>
      facts(
        won === null ? null : { label: t('youWonIt'), value: day(won), hint: `${moment(won)} (${ago(won)})` },
        { label: t('winRate'), value: winRate(statistics.winRatePercentage), hint: t('winRateHint') },
        { label: t('wonTotal'), value: full(statistics.awardedCount) },
        { label: t('wonLastDay'), value: full(statistics.pastDayAwardedCount) },
        { label: t('created'), value: day(created), hint: `${moment(created)} (${ago(created)})` },
        enabled ? null : { label: t('badgeState'), value: t('badgeOff') },
      ),
  });
};
