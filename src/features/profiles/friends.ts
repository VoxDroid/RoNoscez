import { currentUser, type Insight, type Person } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import { type Present, type Sighting, sighting } from '../../core/online.ts';
import type { Run } from '../../core/runtime.ts';
import type { Folder } from '../../core/vault.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { empty, loadInto, moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { circleOf, editLabels, labelOf, star } from './favorites.ts';

type Sort = 'online' | 'name' | 'newest' | 'oldest' | 'account';
type Show = 'all' | 'favorites' | 'online' | 'playing' | 'mutual';

export interface Friend extends Person {
  /** Set while this friend is online. */
  now: Present | null;
  seen: Sighting | null;
  insight: Insight | null;
}

/** The later the larger, with everything unknown at the end of a list that starts with the largest. */
const lastOf = (friend: Friend) => (friend.now ? Number.POSITIVE_INFINITY : (friend.seen?.at ?? 0));

export function sortFriends(friends: readonly Friend[], sort: Sort): Friend[] {
  const name = (a: Friend, b: Friend) => a.displayName.localeCompare(b.displayName);
  /** By a time that may not be known. Those without one come last, whatever the direction. */
  const time = (of: (friend: Friend) => number | null | undefined, direction: 1 | -1) => (a: Friend, b: Friend) => {
    const [first, second] = [of(a), of(b)];
    if (!first || !second) return Number(!first) - Number(!second);
    return direction * (first - second);
  };
  const by = {
    name,
    online: (a: Friend, b: Friend) => (lastOf(a) === lastOf(b) ? 0 : lastOf(b) - lastOf(a)),
    newest: time((friend) => friend.insight?.friendsSince, -1),
    oldest: time((friend) => friend.insight?.friendsSince, 1),
    account: time((friend) => friend.insight?.created, -1),
  }[sort];
  return [...friends].sort((a, b) => by(a, b) || name(a, b));
}

const FILTERS: Record<Show, (friend: Friend, favorites: readonly number[]) => boolean> = {
  all: () => true,
  favorites: (friend, favorites) => favorites.includes(friend.id),
  online: (friend) => friend.now !== null,
  playing: (friend) => Boolean(friend.now?.game),
  mutual: (friend) => (friend.insight?.mutual.length ?? 0) > 0,
};

/** All of your friends in one list, which can be searched, filtered and sorted by more than Roblox does. */
export const friendList: Run<'friendList'> = async ({ api, vault, isOn, page, signal, place, first }) => {
  const app = await first('#friends-web-app');
  const me = currentUser();
  const { id } = page as { id: number | null };
  if (!me || (id !== null && id !== me)) return;

  const mine = circleOf(vault, me);
  const load = async (here: AbortSignal): Promise<Friend[]> => {
    const [ids, online, seen] = await Promise.all([
      api.users.friends(me, here),
      api.users.online(me, here).catch(() => []),
      vault.seen.get(),
    ]);
    ({ favorites, labels } = await mine.get());
    const present = new Map(online.map((friend) => [friend.id, friend]));
    const [people, insights] = await Promise.all([
      api.users.people(ids, here),
      // Everything but the dates can be shown without these.
      Promise.all(ids.map(async (friend) => [friend, await api.users.insight(friend).catch(() => null)] as const)),
    ]);
    const known = new Map(insights);
    return people.map((person) => ({
      ...person,
      now: present.get(person.id) ?? null,
      seen: sighting(seen, me, person.id) ?? null,
      insight: known.get(person.id) ?? null,
    }));
  };

  const row = ({ id, name, displayName, now, seen, insight }: Friend, sort: Sort, here: AbortSignal) =>
    h(
      'article',
      { class: 'rn-row rn-person' },
      picture(api.thumbnails.get('AvatarHeadShot', id), 'round'),
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/users/${id}/profile` }, displayName),
        h('p', {}, `@${name}`),
        isOn('favoriteFriends') && labelOf(labels, id),
      ),
      h(
        'div',
        { class: 'rn-row-side' },
        now
          ? h('strong', { class: 'rn-good', title: now.game }, now.game ?? t('onlineNow'))
          : seen && h('span', { title: moment(seen.at) }, t('lastOnline', ago(seen.at))),
        // Whoever sorts by the age of the accounts wants to see it.
        sort === 'account'
          ? insight?.created
            ? h('small', {}, t('joinedOn', day(insight.created)))
            : null
          : insight?.friendsSince
            ? h('small', {}, t('friendsSince', day(insight.friendsSince)))
            : null,
      ),
      isOn('favoriteFriends') && star(mine, id, displayName, here, true),
    );

  let favorites: number[] = [];
  let labels: Folder[] = [];
  const show = (friends: readonly Friend[], here: AbortSignal) => {
    const list = h('div');
    let sort: Sort = 'online';
    let filter: Show = 'all';
    let text = '';
    let drawing = new AbortController();
    const draw = () => {
      // The stars of the rows before listen no longer.
      drawing.abort();
      drawing = new AbortController();
      const now = AbortSignal.any([here, drawing.signal]);
      const visible = sortFriends(friends, sort).filter(
        (friend) => FILTERS[filter](friend, favorites) && `${friend.displayName}\n@${friend.name}`.toLowerCase().includes(text),
      );
      fill(
        list,
        h('p', { class: 'rn-note', role: 'status' }, t('foundOf', full(visible.length), full(friends.length))),
        visible.length > 0 ? moreList(visible, (friend) => row(friend, sort, now), 30, 'rn-rows') : empty(t('nothingMatches')),
      );
    };
    draw();
    // A star that is pressed stays in its row, also in the list of favorites, until something else is chosen.
    mine.onChange((next) => {
      favorites = next.favorites;
      if (JSON.stringify(next.labels) === JSON.stringify(labels)) return;
      labels = next.labels;
      draw();
    }, here);
    return [
      h(
        'div',
        { class: 'rn-toolbar' },
        searchBox(t('searchFriends'), (value) => {
          text = value.toLowerCase();
          draw();
        }),
        select(
          t('filter'),
          (['all', ...(isOn('favoriteFriends') ? (['favorites'] as const) : []), 'online', 'playing', 'mutual'] as const).map(
            (value) => ({ value, label: t(`friends_${value}`) }),
          ),
          filter,
          (value) => {
            filter = value;
            draw();
          },
        ),
        select(
          t('sort'),
          (['online', 'name', 'newest', 'oldest', 'account'] as const).map((value) => ({
            value,
            label: t(`friendsBy_${value}`),
          })),
          sort,
          (value) => {
            sort = value;
            draw();
          },
        ),
        isOn('favoriteFriends') &&
          button({ label: t('labels'), icon: 'folder', size: 'small', onClick: () => editLabels(api, mine, friends, signal) }),
      ),
      list,
    ];
  };

  const open = () => {
    const body = h('div');
    const closing = new AbortController();
    const here = AbortSignal.any([signal, closing.signal]);
    openDialog(t('friendList'), body, signal, 'rn-wide-dialog').addEventListener('close', () => closing.abort());
    void loadInto({ into: body, signal: here, load: () => load(here), show: (friends) => show(friends, here) });
  };
  place(
    h('div', { class: 'rn rn-pills rn-above' }, button({ label: t('friendList'), icon: 'users', size: 'small', onClick: open })),
    'before',
    app,
  );
};
