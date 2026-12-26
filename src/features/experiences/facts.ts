import type { Experience, Votes } from '../../api/experiences.ts';
import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { ago, day, duration, full, moment, percent, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import type { Spent } from '../../core/spent.ts';
import { promote } from '../../core/vault.ts';
import { button } from '../../ui/controls.ts';
import { empty, type Fact, facts, loadInto, panel, skeleton } from '../../ui/layout.ts';
import { copyText, toast } from '../../ui/overlays.ts';
import { robux } from '../../ui/robux.ts';
import { stack } from '../../ui/stack.ts';
import { offerMaker } from '../home/hidden.ts';
import { offerFolder } from '../home/pins.ts';
import { experienceMeta } from './meta.ts';

const DAY = 86_400_000;

/** Liked votes as a share of all votes, or null when nobody has voted. */
export function rating(votes: Votes | null): number | null {
  const total = votes ? votes.upVotes + votes.downVotes : 0;
  return votes && total > 0 ? votes.upVotes / total : null;
}

/** A rating the way Roblox writes it on its cards: 92.9% is not 93% yet. */
export const rated = (share: number): string => percent(Math.floor(share * 100 + 1e-6) / 100);

export function visitsPerDay(experience: Experience, now = Date.now()): number {
  return Math.round(experience.visits / Math.max(1, (now - experience.created) / DAY));
}

/** An id that can be copied with one press. */
export function copyable(id: number): HTMLElement {
  return button({ label: String(id), icon: 'copy', kind: 'quiet', size: 'small', onClick: () => void copyText(String(id)) });
}

function ratingFact(votes: Votes | null): Fact | null {
  const share = rating(votes);
  if (!votes || share === null) return null;
  return {
    label: t('rating'),
    value: percent(share, 1),
    hint: t('ratingHint', full(votes.upVotes), full(votes.downVotes)),
  };
}

function weekFact(minutes: number | undefined): Fact | null {
  return minutes ? { label: t('yourWeek'), value: duration(minutes), hint: t('yourWeekHint') } : null;
}

/** What this account spent in an experience, as far as Lifetime spending has read it. */
export function spentFact(spent: Spent, universeId: number): Fact | null {
  if (spent.userId === null || spent.userId !== currentUser()) return null;
  const total = spent.list.reduce((sum, entry) => (entry.universe === universeId ? sum + entry.amount : sum), 0);
  return total > 0
    ? { label: t('spentHere'), value: h('span', { class: 'rn-private' }, robux(total)), hint: t('spentHereHint', day(spent.at)) }
    : null;
}

export const experienceFacts: Run<'experienceFacts'> = async (context) => {
  const { api, vault, isOn, signal, place, first } = context;
  const { universeId, placeId, rootPlaceId, placeName } = await experienceMeta(context);
  const description = await first('.game-description-container');
  const { root, body, actions } = panel(t('aboutTheNumbers'), 'experience-facts');

  const experience = (name: string) => ({ universeId, placeId: rootPlaceId, name });
  const same = (other: { universeId: number }) => other.universeId === universeId;

  const listButton = async (cell: 'pins' | 'hidden') => {
    const labels = cell === 'pins' ? (['pin', 'unpin'] as const) : (['hide', 'unhide'] as const);
    let on = false;
    /** A button that would do nothing is worse than none. What is pinned can always be let go. */
    const offer = () => {
      slot.hidden = !isOn(cell === 'pins' ? 'pins' : 'hiddenExperiences') && !(cell === 'pins' && on);
    };
    const draw = (active: boolean) => {
      on = active;
      const next = button({
        label: t(labels[active ? 1 : 0]),
        icon: cell === 'hidden' ? 'eyeOff' : active ? 'pinned' : 'pin',
        size: 'small',
        onClick: () => void flip(),
      });
      next.setAttribute('aria-pressed', String(active));
      slot.replaceChildren(next);
      offer();
    };
    const flip = async () => {
      const known = await api.experiences.get(universeId).catch(() => null);
      const name = known?.name || placeName || String(universeId);
      const list = await vault[cell].update((saved) =>
        saved.some(same) ? saved.filter((other) => !same(other)) : promote(saved, experience(name), same, 500),
      );
      const active = list.some(same);
      draw(active);
      slot.querySelector('button')?.focus();
      const maker = cell === 'hidden' && active ? known?.creator : null;
      const said = t(cell === 'pins' ? (active ? 'pinned' : 'unpinned') : active ? 'hidden' : 'unhidden', name);
      const more = cell === 'pins' && active ? await offerFolder(vault, universeId) : maker && offerMaker(api, vault, maker);
      toast(said, 'check', undefined, undefined, more);
    };
    const slot = h('span', { class: 'rn-slot' });
    draw((await vault[cell].get()).some(same));
    vault[cell].onChange((saved) => draw(saved.some(same)), signal);
    vault.settings.onChange(offer, signal);
    return slot;
  };
  actions.append(await listButton('pins'), await listButton('hidden'));

  stack(place, 'after', description, 'rn-about-panels', 2, root);
  await loadInto({
    into: body,
    signal,
    waiting: () => skeleton(1),
    load: () =>
      Promise.all([
        api.experiences.get(universeId),
        api.experiences.votes(universeId).catch(() => null),
        currentUser() ? api.users.week(signal).catch(() => null) : null,
        vault.spent.get(),
      ]),
    show: ([details, votes, week, spent]) =>
      details
        ? facts(
            ratingFact(votes),
            weekFact(week?.get(universeId)),
            spentFact(spent, universeId),
            { label: t('updated'), value: ago(details.updated), hint: moment(details.updated) },
            { label: t('created'), value: day(details.created), hint: moment(details.created) },
            { label: t('visitsPerDay'), value: short(visitsPerDay(details)), hint: t('visitsPerDayHint', full(details.visits)) },
            { label: t('placeId'), value: copyable(placeId) },
            { label: t('universeId'), value: copyable(universeId) },
          )
        : empty(t('noDetails')),
  });
};
