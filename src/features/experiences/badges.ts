import type { Badge } from '../../api/experiences.ts';
import { currentUser, type Person } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, full, moment, percent } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { button, select } from '../../ui/controls.ts';
import { empty, loadInto, moreList, panel, skeleton } from '../../ui/layout.ts';
import { toast } from '../../ui/overlays.ts';
import { pickFriend } from '../../ui/pick.ts';
import { picture } from '../../ui/picture.ts';
import { experienceMeta } from './meta.ts';

/** How many badges are shown at first, and how many more each time. */
const STEP = 6;

/** Roblox says for about a thousand badges a minute when they were won. */
const AT_ONCE = 900;
const PAUSE = 61_000;
const TRIES = 4;

interface Found {
  badges: Badge[];
  /** When you won which, or null as long as that is not known. */
  won: Map<number, number> | null;
  complete: boolean;
}

type Sort = 'original' | 'rarest' | 'easiest' | 'newest';
type Show = 'all' | 'won' | 'left' | 'theirs';

/** `theirs` are the badges of the friend you compare with. Under that name, only what they have and you do not is shown. */
export function arrange(
  badges: readonly Badge[],
  won: ReadonlyMap<number, number>,
  sort: Sort,
  show: Show,
  theirs: ReadonlyMap<number, number> = new Map(),
): Badge[] {
  const list = badges.filter(({ id }) => {
    if (show === 'theirs') return theirs.has(id) && !won.has(id);
    return show === 'all' || won.has(id) === (show === 'won');
  });
  // By the share that stands on each. Many share one, and of those the badge that fewer people have comes first.
  const rarity = ({ statistics: a }: Badge, { statistics: b }: Badge) =>
    a.winRatePercentage - b.winRatePercentage || a.awardedCount - b.awardedCount;
  if (sort === 'rarest') list.sort(rarity);
  if (sort === 'easiest') list.sort((a, b) => rarity(b, a));
  if (sort === 'newest') list.sort((a, b) => b.created - a.created);
  return list;
}

/** Hard badges are won by so few that a plain rounded number would say 0%. That is only right when nobody has it. */
export function winRate(share: number, count: number): string {
  if (count === 0) return percent(0);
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
  /** A friend whose badges stand next to yours. */
  let other: { person: Person; dates: Map<number, number> } | null = null;

  const row = (badge: Badge, wonAt: number | undefined, known: boolean) => {
    const { awardedCount, pastDayAwardedCount, winRatePercentage } = badge.statistics;
    return h(
      'article',
      { class: `rn-row${known && wonAt === undefined ? ' rn-dim' : ''}` },
      picture(api.thumbnails.get('BadgeIcon', badge.id), 'round'),
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/badges/${badge.id}/badge`, title: badge.displayName }, badge.displayName),
        h('p', {}, badge.displayDescription),
        other?.dates.has(badge.id) &&
          h(
            'span',
            { class: 'rn-other', title: moment(other.dates.get(badge.id) as number) },
            picture(api.thumbnails.get('AvatarHeadShot', other.person.id), 'round'),
            t('friendWon', other.person.displayName, ago(other.dates.get(badge.id) as number)),
          ),
      ),
      h(
        'div',
        { class: 'rn-row-side' },
        wonAt === undefined
          ? winRatePercentage < 0.001 && pastDayAwardedCount > 0
            ? // Roblox rounds the share to 0 where many people play, so all of them would look the same.
              h(
                'strong',
                { title: `${t('winRate')}: ${winRate(winRatePercentage, awardedCount)}` },
                t('wonYesterday', full(pastDayAwardedCount)),
              )
            : h('strong', { title: t('winRateHint') }, winRate(winRatePercentage, awardedCount))
          : h('strong', { class: 'rn-good', title: moment(wonAt) }, t('wonAgo', ago(wonAt))),
        h('small', { title: t('wonYesterday', full(pastDayAwardedCount)) }, plural('wonBy', awardedCount)),
      ),
    );
  };

  /** Whether the dates are still to come, because Roblox gives only so many at a time. */
  let later = false;
  const present = ({ badges, won, complete }: Found, open = STEP) => {
    // With nothing to show, Roblox's own list stays.
    root.hidden = badges.length === 0;
    root.classList.toggle('rn-instead', !root.hidden);
    const dates = won ?? new Map<number, number>();
    const count = `${full(badges.length)}${complete ? '' : '+'}`;
    const list = h('div');
    const draw = (rows = STEP) => {
      const mine = won ? t('badgesWon', full(dates.size), count) : count;
      fill(
        detail,
        mine,
        later && ` · ${t('loading')}`,
        other && [' · ', h('span', { class: 'rn-other-name' }, other.person.displayName), ': ', full(other.dates.size)],
      );
      const visible = arrange(badges, dates, sort, show, other?.dates);
      fill(
        list,
        visible.length > 0
          ? moreList(visible, (badge) => row(badge, dates.get(badge.id), won !== null), STEP, 'rn-rows', rows)
          : empty(t('noBadgesHere'), 'badge'),
      );
    };
    const sorts = (['original', 'rarest', 'easiest', 'newest'] as const).map((value) => ({ value, label: t(`sort_${value}`) }));
    /** The button that was pressed is a new one now. */
    const focusCompare = () => actions.querySelector<HTMLElement>('.rn-compare')?.focus();
    let choice = 0;
    const compare = async (person: Person) => {
      const mine = ++choice;
      const ids = badges.map(({ id }) => id);
      const arrived = toast(t('loading'), 'users');
      const found = await api.experiences.badgeDates(person.id, ids, signal).catch((error) => {
        // Keeping them private is an answer. Being too busy to say is none.
        if (error instanceof ApiError && error.kind === 'forbidden') return new Map<number, number>();
        return null;
      });
      arrived();
      // Somebody else may have been chosen since.
      if (signal.aborted || mine !== choice) return;
      // Roblox gives the same answer for somebody who has none and for one who keeps them private.
      if (!found) return void toast(t('error_server'), 'warning');
      if (found.size === 0) return void toast(t('friendNoBadges', person.displayName), 'badge', undefined, 'person');
      other = { person, dates: found };
      drawActions();
      draw();
      focusCompare();
    };
    const stop = () => {
      choice++;
      other = null;
      if (show === 'theirs') show = 'all';
      drawActions();
      draw();
      focusCompare();
    };
    const compareButton = () => {
      const control = button({
        label: other ? t('stopComparing', other.person.displayName) : t('compareWith'),
        icon: other ? 'close' : 'users',
        kind: 'quiet',
        size: 'small',
        onClick: () =>
          other ? stop() : user && pickFriend(api, user, t('compareWith'), signal, (person) => void compare(person)),
      });
      control.classList.add('rn-compare');
      return control;
    };
    const drawActions = () =>
      fill(
        actions,
        won && badges.length > 0 && compareButton(),
        won &&
          select(
            t('filter'),
            [
              ...(['all', 'won', 'left'] as const).map((value) => ({ value, label: t(`show_${value}`) })),
              ...(other ? [{ value: 'theirs' as const, label: t('show_theirs', other.person.displayName) }] : []),
            ],
            show,
            (value: Show) => {
              show = value;
              draw();
            },
          ),
        select(t('sort'), sorts, sort, (value) => {
          sort = value;
          draw();
        }),
      );
    drawActions();
    draw(open);
    return [
      won && h('progress', { class: 'rn-progress', max: badges.length, value: dates.size, 'aria-label': t('badges') }),
      list,
    ];
  };

  // In the place of Roblox's own list from the start, about as high as what comes, so that nothing jumps.
  root.classList.add('rn-instead');
  body.append(skeleton(STEP));
  place(root, 'before', original);
  await whenVisible(root, signal);
  let found: Found = { badges: [], won: null, complete: true };
  const readDates = async () => {
    const ids = found.badges.map(({ id }) => id);
    later = false;
    // Without the dates the list is still useful, so a refusal is not an error.
    return api.experiences.badgeDates(user as number, ids, signal).catch((error: unknown) => {
      later = error instanceof ApiError && error.kind === 'busy';
      return null;
    });
  };
  await loadInto({
    into: body,
    signal,
    waiting: () => skeleton(STEP),
    load: async () => {
      // Also runs again behind "Try again".
      root.classList.add('rn-instead');
      const { data, complete } = await api.experiences.badges(universeId, signal).catch((error: unknown) => {
        // Better Roblox's list than none.
        root.classList.remove('rn-instead');
        throw error;
      });
      found = { badges: data.filter((badge) => badge.enabled), won: null, complete };
      later = user !== null && found.badges.length > AT_ONCE;
      if (user && found.badges.length > 0 && !later) found.won = await readDates();
      return found;
    },
    show: present,
  });
  /** Draws it all again for somebody who may be reading: as much stays open, and the keyboard stays where it was. */
  const redraw = () => {
    const held = document.activeElement as HTMLElement;
    const had = root.contains(held);
    const nameOf = (control: Element) =>
      control.getAttribute('href') ?? control.closest('label')?.firstElementChild?.textContent ?? control.textContent;
    fill(body, present(found, Math.max(STEP, body.querySelectorAll('li').length)));
    if (!had) return;
    const same = [...root.querySelectorAll<HTMLElement>('a, button, select')].find((other) => nameOf(other) === nameOf(held));
    same?.focus({ preventScroll: true });
  };
  // Nobody waits for minutes in front of an empty box, so these come into the list when they are there.
  for (let tries = 0; later && tries < TRIES && !signal.aborted; tries++) {
    if (tries > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE));
    found.won = await readDates();
    // After the last time, it says no longer that they are on their way.
    if (tries === TRIES - 1) later = false;
    if (!signal.aborted && !later) redraw();
  }
};
