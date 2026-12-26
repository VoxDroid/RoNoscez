import type { Place } from '../../api/experiences.ts';
import { h } from '../../core/dom.ts';
import { ago, full, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { t } from '../../core/i18n.ts';
import { join } from '../../core/join.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { button } from '../../ui/controls.ts';
import { moreList, panel, pill } from '../../ui/layout.ts';
import { experienceMeta } from './meta.ts';

export const experiencePlaces: Run<'experiencePlaces'> = async (context) => {
  const { api, signal, place, first } = context;
  const { universeId, placeId } = await experienceMeta(context);
  const about = await first('.game-about-tab-container');
  await whenVisible(about, signal);
  const { data, complete } = await api.experiences.places(universeId, signal).catch((error: unknown) => {
    // As with friends: a refusal is nothing to show, and most experiences have only one place anyway.
    if (error instanceof ApiError) return { data: [] as Place[], complete: true };
    throw error;
  });
  // Most experiences have one place, and a list of one says nothing.
  if (data.length < 2) return;

  // Where everybody starts and where you are, before all the others.
  const rank = (entry: Place) => (entry.isRootPlace ? 0 : entry.id === placeId ? 1 : 2);
  data.sort((a, b) => rank(a) - rank(b));
  const { root, body, detail } = panel(t('places'), 'places');
  detail.textContent = `${full(data.length)}${complete ? '' : '+'}`;
  const row = (entry: Place) =>
    h(
      'article',
      { class: 'rn-row' },
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/games/${entry.id}/place`, title: entry.name }, entry.name),
        h('p', { title: moment(entry.updated) }, t('updatedAgo', ago(entry.updated))),
      ),
      entry.isRootPlace && pill(t('startPlace')),
      entry.id === placeId && pill(t('thisPlace')),
      button({ label: t('join'), icon: 'play', size: 'small', onClick: () => join(entry.id) }),
    );
  body.append(moreList(data, row, 6, 'rn-rows'));
  place(root, 'after', about);
};
