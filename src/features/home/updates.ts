import type { Experience } from '../../api/experiences.ts';
import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { ago, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { moreList, panel } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { experienceMeta } from '../experiences/meta.ts';
import { HOME_ANCHOR, homePanel } from './panels.ts';

/** After this long, an update is no news any more. */
const NEWS = 7 * 24 * 60 * 60_000;

/** What was updated of late, and since somebody was last there. The latest update comes first. */
export function news(known: readonly Experience[], visits: Readonly<Record<string, number>>, now: number): Experience[] {
  return known.filter(({ id, updated }) => updated > Math.max(visits[id] ?? 0, now - NEWS)).sort((a, b) => b.updated - a.updated);
}

/** The experiences you play or pinned that have an update you have not seen, in a row on Home. */
export const freshUpdates: Run<'freshUpdates'> = async (context) => {
  const { api, vault, isOn, page, signal, place, first } = context;
  if (page.kind === 'experience') {
    const { universeId } = await experienceMeta(context);
    await vault.visits.update((visits) => ({ ...visits, [universeId]: Date.now() }));
    return;
  }
  const anchor = await first(HOME_ANCHOR);
  if (!currentUser()) return;
  const [played, pinned, visits, hidden] = await Promise.all([
    // Without this list, there are still the pinned ones.
    api.experiences.played(signal).catch(() => []),
    vault.pins.get(),
    vault.visits.get(),
    isOn('hiddenExperiences') ? vault.hidden.get() : [],
  ]);
  if (signal.aborted) return;
  const gone = new Set(hidden.map(({ universeId }) => universeId));
  const ids = new Set([...played, ...pinned].map(({ universeId }) => universeId).filter((id) => !gone.has(id)));
  const known = await Promise.all([...ids].map((id) => api.experiences.get(id).catch(() => null)));
  const fresh = news(
    known.filter((entry) => entry !== null),
    visits,
    Date.now(),
  );
  if (fresh.length === 0 || signal.aborted) return;

  const { root, body } = panel(t('freshUpdates'), 'updates');
  const tile = ({ id, rootPlaceId, name, updated }: Experience) =>
    h(
      'a',
      { class: 'rn-tile', href: `/games/${rootPlaceId}/experience`, title: name },
      picture(api.thumbnails.get('GameIcon', id)),
      h('span', { class: 'rn-tile-name' }, name),
      h('span', { class: 'rn-tile-numbers' }, h('span', { title: moment(updated) }, t('updatedAgo', ago(updated)))),
    );
  body.append(moreList(fresh, tile, 12, 'rn-tiles'));
  homePanel(place, anchor, 'updates', root);
};
