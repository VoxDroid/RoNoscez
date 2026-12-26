import type { Experience } from '../../api/experiences.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, moment } from '../../core/format.ts';
import { NOTHING, unwanted, wantedBy } from '../../core/hiding.ts';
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
  /** One in the future was written while the clock of the computer was wrong. */
  const visit = (id: number) => ((visits[id] ?? 0) > now ? 0 : (visits[id] ?? 0));
  return known.filter(({ id, updated }) => updated > Math.max(visit(id), now - NEWS)).sort((a, b) => b.updated - a.updated);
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
  let wanted = wantedBy(NOTHING);
  let redraw: () => void = () => undefined;
  const [played, pinned, visits] = await Promise.all([
    // Without this list, there are still the pinned ones.
    api.experiences.played(signal).catch(() => []),
    vault.pins.get(),
    vault.visits.get(),
    unwanted(
      vault,
      () => isOn('hiddenExperiences'),
      signal,
      (next) => {
        wanted = wantedBy(next);
        redraw();
      },
    ).then((now) => {
      // Taken at once: until the others have answered, it can change again.
      wanted = wantedBy(now);
    }),
  ]);
  if (signal.aborted) return;
  const ids = new Set([...played, ...pinned].map(({ universeId }) => universeId));
  const known = await Promise.all([...ids].map((id) => api.experiences.get(id).catch(() => null)));
  if (signal.aborted) return;
  const experiences = known.filter((entry) => entry !== null);
  let seen = visits;

  const { root, body } = panel(t('freshUpdates'), 'updates');
  const tile = ({ id, rootPlaceId, name, updated }: Experience) =>
    h(
      'a',
      { class: 'rn-tile', href: `/games/${rootPlaceId}/experience`, title: name },
      picture(api.thumbnails.get('GameIcon', id)),
      h('span', { class: 'rn-tile-name' }, name),
      h('span', { class: 'rn-tile-numbers' }, h('span', { title: moment(updated) }, t('updatedAgo', ago(updated)))),
    );
  let shown = '';
  const draw = () => {
    const fresh = news(experiences, seen, Date.now()).filter(({ rootPlaceId: placeId, name }) => wanted({ placeId, name }));
    const now = fresh.map(({ id }) => id).join();
    root.hidden = fresh.length === 0;
    // The same ones as before, so there is nothing to disturb.
    if (now === shown) return;
    if (!shown) homePanel(place, anchor, 'updates', root);
    shown = now;
    fill(body, moreList(fresh, tile, 12, 'rn-tiles'));
  };
  redraw = draw;
  const visited = (next: typeof visits) => {
    seen = next;
    draw();
  };
  draw();
  vault.visits.onChange(visited, signal);
  // On the way back, the browser can show this page as it was left.
  addEventListener('pageshow', (event) => event.persisted && void vault.visits.get().then(visited), { signal });
};
