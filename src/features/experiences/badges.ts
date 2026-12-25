import type { Badge } from '../../api/experiences.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, full, moment, percent } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { select } from '../../ui/controls.ts';
import { empty, loadInto, moreList, panel } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { experienceMeta } from './meta.ts';

type Sort = 'original' | 'rarest' | 'easiest' | 'newest';
type Show = 'all' | 'won' | 'left';

export function arrange(badges: readonly Badge[], won: ReadonlyMap<number, number>, sort: Sort, show: Show): Badge[] {
  const list = badges.filter((badge) => show === 'all' || won.has(badge.id) === (show === 'won'));
  if (sort === 'rarest') list.sort((a, b) => a.statistics.awardedCount - b.statistics.awardedCount);
  if (sort === 'easiest') list.sort((a, b) => b.statistics.awardedCount - a.statistics.awardedCount);
  if (sort === 'newest') list.sort((a, b) => b.created - a.created);
  return list;
}

/** Hard badges are won by so few that a plain rounded number would say 0%. */
export function winRate(share: number): string {
  return share < 0.001 ? `<${percent(0.001, 1)}` : percent(share, 1);
}

export const experienceBadges: Run<'experienceBadges'> = async (context) => {
  const { api, signal, place, first } = context;
  const { universeId } = await experienceMeta(context);
  const original = await first('.game-badges-list');
  const { root, body, actions, detail } = panel(t('badges'), 'badges');
  const user = currentUser();
  let sort: Sort = 'original';
  let show: Show = 'all';

  const row = (badge: Badge, wonAt: number | undefined, known: boolean) => {
    const { awardedCount, pastDayAwardedCount, winRatePercentage } = badge.statistics;
    return h(
      'article',
      { class: `rn-row${known && wonAt === undefined ? ' rn-dim' : ''}` },
      picture(api.thumbnails.get('BadgeIcon', badge.id), 'round'),
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/badges/${badge.id}/badge` }, badge.displayName),
        h('p', {}, badge.displayDescription),
      ),
      h(
        'div',
        { class: 'rn-row-side' },
        wonAt === undefined
          ? winRatePercentage < 0.001 && pastDayAwardedCount > 0
            ? // Roblox rounds the share to 0 where many people play, so all of them would look the same.
              h(
                'strong',
                { title: `${t('winRate')}: ${winRate(winRatePercentage)}` },
                t('wonYesterday', full(pastDayAwardedCount)),
              )
            : h('strong', { title: t('winRateHint') }, winRate(winRatePercentage))
          : h('strong', { class: 'rn-good', title: moment(wonAt) }, t('wonAgo', ago(wonAt))),
        h('small', { title: t('wonYesterday', full(pastDayAwardedCount)) }, plural('wonBy', awardedCount)),
      ),
    );
  };

  place(root, 'before', original);
  await whenVisible(root, signal);
  await loadInto({
    into: body,
    signal,
    load: async () => {
      const { data, complete } = await api.experiences.badges(universeId, signal);
      const badges = data.filter((badge) => badge.enabled);
      // Without the dates the list is still useful, so a refusal is not an error.
      const won =
        user && badges.length > 0
          ? await api.experiences
              .badgeDates(
                user,
                badges.map((badge) => badge.id),
                signal,
              )
              .catch(() => null)
          : null;
      return { badges, won, complete };
    },
    show: ({ badges, won, complete }) => {
      root.classList.add('rn-instead');
      const dates = won ?? new Map<number, number>();
      const count = `${full(badges.length)}${complete ? '' : '+'}`;
      detail.textContent = won ? t('badgesWon', full(dates.size), count) : count;
      const list = h('div');
      const draw = () => {
        const visible = arrange(badges, dates, sort, show);
        fill(
          list,
          visible.length > 0
            ? moreList(visible, (badge) => row(badge, dates.get(badge.id), won !== null), 6, 'rn-rows')
            : empty(t('noBadgesHere'), 'badge'),
        );
      };
      const sorts = (['original', 'rarest', 'easiest', 'newest'] as const).map((value) => ({ value, label: t(`sort_${value}`) }));
      const shows = (['all', 'won', 'left'] as const).map((value) => ({ value, label: t(`show_${value}`) }));
      fill(
        actions,
        won &&
          select(t('filter'), shows, show, (value) => {
            show = value;
            draw();
          }),
        select(t('sort'), sorts, sort, (value) => {
          sort = value;
          draw();
        }),
      );
      draw();
      return [
        won && h('progress', { class: 'rn-progress', max: badges.length, value: dates.size, 'aria-label': t('badges') }),
        list,
      ];
    },
  });
};
