import type { Experience } from '../../api/experiences.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, moment } from '../../core/format.ts';
import { NOTHING, unwanted, wantedBy } from '../../core/hiding.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { moreList, panel } from '../../ui/layout.ts';
import { toast } from '../../ui/overlays.ts';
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
  const recent = new Set(played.map(({ universeId }) => universeId));
  const ids = new Set([...recent, ...pinned.map(({ universeId }) => universeId)]);
  const known = await Promise.all([...ids].map((id) => api.experiences.get(id).catch(() => null)));
  if (signal.aborted) return;
  const experiences = known.filter((entry) => entry !== null);
  let seen = visits;

  const { root, body, actions } = panel(t('freshUpdates'), 'updates');
  const tile = ({ id, rootPlaceId, name, updated }: Experience) =>
    h(
      'a',
      { class: 'rn-tile', href: `/games/${rootPlaceId}/experience`, title: name },
      picture(api.thumbnails.get('GameIcon', id)),
      h('span', { class: 'rn-tile-name' }, name),
      h('span', { class: 'rn-tile-numbers' }, h('span', { title: moment(updated) }, t('updatedAgo', ago(updated)))),
    );
  let fresh: Experience[] = [];
  /** Whether somebody asked for more than the first line. */
  let all = false;
  /** As many tiles as one line holds, from the measures in the style. Before anything is laid out, it cannot be said. */
  const perLine = () => Math.floor((body.clientWidth + 12) / 140) || 12;
  const tiles = (line: number) => {
    if (all) return moreList(fresh, tile, 24, 'rn-tiles');
    const more = button({
      label: t('showMore'),
      onClick: () => {
        all = true;
        draw();
        // Keyboard users carry on at the first new one.
        body.querySelectorAll<HTMLElement>('a')[line]?.focus();
      },
    });
    more.classList.add('rn-wide');
    return [moreList(fresh.slice(0, line), tile, line, 'rn-tiles'), fresh.length > line && more];
  };
  let shown = '';
  let drawn = '';
  const draw = () => {
    fresh = news(experiences, seen, Date.now()).filter(
      // With pins switched off, what somebody only pinned is not in here either.
      ({ id, rootPlaceId: placeId, name }) => (recent.has(id) || isOn('pins')) && wanted({ placeId, name }),
    );
    const now = fresh.map(({ id }) => id).join();
    root.hidden = fresh.length === 0;
    // In the page first, because it is measured.
    if (now && !shown) homePanel(place, anchor, 'updates', root);
    shown = now;
    const line = perLine();
    const next = `${all || line}:${now}`;
    // The same ones as before, so there is nothing to disturb.
    if (next === drawn) return;
    drawn = next;
    fill(body, tiles(line));
  };
  /** Takes them all for seen, also those behind "Show more". */
  const markSeen = async () => {
    const ids = fresh.map(({ id }) => id);
    let before: Record<string, number> = {};
    await vault.visits.update((saved) => {
      before = saved;
      return { ...saved, ...Object.fromEntries(ids.map((id) => [id, Date.now()])) };
    });
    toast(t('markedSeen'), 'check', () => {
      void vault.visits.update((saved) => {
        const rest = Object.entries(saved).filter(([id]) => !ids.includes(Number(id)));
        const old = ids.flatMap((id) => (before[id] === undefined ? [] : [[id, before[id]]]));
        return Object.fromEntries([...rest, ...old]);
      });
    });
  };
  // In a private window it could not be written down.
  if (!vault.visits.frozen)
    actions.append(button({ label: t('markSeen'), kind: 'quiet', size: 'small', onClick: () => void markSeen() }));
  redraw = draw;
  const visited = (next: typeof visits) => {
    seen = next;
    draw();
  };
  draw();
  vault.visits.onChange(visited, signal);
  vault.settings.onChange(draw, signal);
  // Another width holds another number of tiles, and a row that was hidden has none until it is shown.
  // The heading is watched, because drawing does not change its height.
  const width = new ResizeObserver(draw);
  width.observe(root.firstElementChild as Element);
  signal.addEventListener('abort', () => width.disconnect());
  // On the way back, the browser can show this page as it was left.
  addEventListener('pageshow', (event) => event.persisted && void vault.visits.get().then(visited), { signal });
};
