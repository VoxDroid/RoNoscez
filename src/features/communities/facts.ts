import type { Work } from '../../api/communities.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, moment, short } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { moreList, pill } from '../../ui/layout.ts';
import { copyText, openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** From here on Roblox writes "10K+". */
const ROUNDED = 10_000;
/** The most visited experiences, whose players are added up. The rest hardly count. */
const BUSIEST = 100;

/** Exact numbers under the name of a community, and everything it has made. */
export const communityFacts: Run<'communityFacts'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.group-profile-header');
  const slots = (['members', 'created', 'visits', 'playing'] as const).map((name) => at(name, h('span', { class: 'rn-slot' })));
  const [members, created, visits, playing] = slots as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  const copy = button({ label: t('communityId', id), icon: 'copy', size: 'small', onClick: () => void copyText(String(id)) });
  copy.classList.add('rn-plain');
  shelf(place, header, slots, at('id', copy));

  const show = (works: Work[]) =>
    openDialog(
      t('experiences'),
      moreList(
        works,
        (work) =>
          h(
            'article',
            { class: 'rn-row' },
            picture(api.thumbnails.get('GameIcon', work.id)),
            h(
              'div',
              { class: 'rn-row-text' },
              h('a', { href: `/games/${work.rootPlace.id}/experience` }, work.name),
              h('p', { title: moment(work.updated) }, t('updatedAgo', ago(work.updated))),
            ),
            h('div', { class: 'rn-row-side' }, h('strong', {}, full(work.placeVisits)), h('small', {}, t('visits'))),
          ),
        12,
        'rn-rows',
      ),
      signal,
    );

  await Promise.all([
    api.communities.get(id, signal).then(({ memberCount }) => {
      // Roblox writes smaller numbers in full, a few pixels higher.
      if (memberCount >= ROUNDED) fill(members, pill(plural('members', memberCount), 'users'));
    }),
    api.communities
      .created(id, signal)
      .then((time) => time && fill(created, pill(t('createdOn', day(time)), 'clock', `${moment(time)} (${ago(time)})`))),
    api.communities.experiences(id, signal).then(async ({ data, complete }) => {
      if (data.length === 0) return;
      const works = [...data].sort((a, b) => b.placeVisits - a.placeVisits);
      const total = works.reduce((sum, work) => sum + work.placeVisits, 0);
      const open = button({
        label: t('totalVisits', `${short(total)}${complete ? '' : '+'}`),
        icon: 'play',
        size: 'small',
        onClick: () => show(works),
      });
      open.title = plural('experienceCount', works.length);
      fill(visits, open);
      const now = await Promise.all(works.slice(0, BUSIEST).map((work) => api.experiences.get(work.id)));
      const players = now.reduce((sum, details) => sum + (details?.playing ?? 0), 0);
      if (players > 0) fill(playing, pill(t('playingNow', full(players)), 'users', t('playingNowHint')));
    }),
  ]);
};
