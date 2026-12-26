import type { Experience } from '../../api/experiences.ts';
import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { ago, day, full, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import { join } from '../../core/join.ts';
import type { Run } from '../../core/runtime.ts';
import { button, linkButton } from '../../ui/controls.ts';
import { facts } from '../../ui/layout.ts';
import { linkTo, onTile, peek } from '../../ui/peek.ts';
import { picture } from '../../ui/picture.ts';
import { winRate } from './badges.ts';

/** A small window about a badge: which experience it is from, how rare it is, and a way right into that experience. */
export const badgePeek: Run<'badgePeek'> = ({ api, signal }) => {
  const badgeLink = linkTo(/\/badges\/(\d+)(?:\/|$)/);
  peek(
    {
      // Our own list of badges says it all already.
      find: (target) => {
        const found = badgeLink(target);
        return found?.link.closest('.rn-badges') ? null : found;
      },
      reach: true,
      draw: async ({ id, link }, show) => {
        const { name } = onTile(link);
        const wait = () => h('span', { class: 'rn-wait' });
        if (name)
          show([
            h('strong', {}, name),
            facts(
              { label: t('winRate'), value: wait() },
              { label: t('wonTotal'), value: wait() },
              { label: t('created'), value: wait() },
            ),
          ]);
        const badge = await api.experiences.badge(id, signal);
        const { statistics: numbers, awardingUniverse: from } = badge;
        const me = currentUser();
        // Kept, so that it does not blink when the rest is drawn.
        const icon = from && picture(api.thumbnails.get('GameIcon', from.id));
        // Undefined is on its way, and null is not coming.
        let game: Experience | null | undefined;
        let won: number | undefined;
        const draw = () =>
          show([
            h('strong', {}, badge.displayName),
            badge.displayDescription && h('p', { class: 'rn-peek-about' }, badge.displayDescription),
            from &&
              h(
                'div',
                { class: 'rn-peek-from' },
                icon,
                h(
                  'div',
                  {},
                  h('strong', {}, from.name),
                  h('p', {}, game ? t('playingNow', full(game.playing)) : game === null ? '–' : wait()),
                ),
              ),
            facts(
              { label: t('winRate'), value: winRate(numbers.winRatePercentage, numbers.awardedCount) },
              { label: t('wonTotal'), value: short(numbers.awardedCount) },
              won === undefined ? { label: t('created'), value: ago(badge.created) } : { label: t('youWonIt'), value: day(won) },
            ),
            from &&
              h(
                'div',
                { class: 'rn-peek-actions' },
                button({ label: t('play'), icon: 'play', kind: 'primary', size: 'small', onClick: () => join(from.rootPlaceId) }),
                linkButton({ label: t('openExperience'), size: 'small', href: `/games/${from.rootPlaceId}/experience` }),
              ),
          ]);
        draw();
        /** The rest is worth less than waiting for all of it. */
        const add = (asked: Promise<unknown>) => asked.then(draw, () => undefined);
        await Promise.all([
          from &&
            add(
              api.experiences.get(from.id).then(
                (found) => (game = found),
                () => (game = null),
              ),
            ),
          me !== null && add(api.experiences.badgeDates(me, [id], signal).then((dates) => (won = dates.get(id)))),
        ]);
      },
    },
    signal,
  );
};
