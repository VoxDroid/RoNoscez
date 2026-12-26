import { allPages, lookUp } from '../../api/shared.ts';
import type { FriendRequest, Origin, Person } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, full, moment } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { select } from '../../ui/controls.ts';
import { empty, loadInto, moreList } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { about, factsOf, isNew, quietly, whole } from './strangers.ts';

type Show = 'all' | 'mutual' | 'old' | 'week' | 'year';
type Order = 'original' | 'newest' | 'oldest';

const DAY = 24 * 60 * 60_000;
/** Roblox answers with a hundred at a time, and nobody is kept waiting for more than ten answers. */
const MOST = 10;

/** A request with what it takes to show it in a list of our own. */
export interface Sender extends Person, FriendRequest {
  /** When the account was made, if Roblox says. */
  created: number | null;
}

interface Everyone {
  senders: Sender[];
  complete: boolean;
}

// Somebody whose account has no known age is never left out.
const FILTERS: Record<Show, (sender: Sender) => boolean> = {
  all: () => true,
  mutual: ({ mutual }) => mutual > 0,
  old: ({ created }) => created === null || !isNew(created),
  week: ({ sent }) => Date.now() - sent < 7 * DAY,
  year: ({ sent }) => Date.now() - sent > 365 * DAY,
};

export function sortRequests(senders: readonly Sender[], order: Order): Sender[] {
  const direction = { original: 0, newest: -1, oldest: 1 }[order];
  return [...senders].sort((a, b) => direction * (a.sent - b.sent));
}

/** What Roblox does not say itself. For a request from an experience it names the experience. */
const CAME: Record<Origin, () => string> = {
  UserProfile: () => t('requestFromProfile'),
  PlayerSearch: () => t('requestFromSearch'),
  FriendRecommendations: () => t('requestSuggested'),
  UserCommunities: () => t('requestFromCommunity'),
};

const sentOf = ({ sent, origin }: FriendRequest) => [
  h('span', { title: moment(sent) }, t('requestSent', whole(ago(sent)))),
  origin && h('span', {}, CAME[origin]()),
];

/** Helps to tell friends from strangers: how old an account is, whom you both know, and since when they wait. */
export const friendRequests: Run<'friendRequests'> = ({ api, signal, each, follow, place }) => {
  const requestOf = lookUp((cursor) => api.users.requests(cursor, signal));

  const readAll = async (here: AbortSignal): Promise<Everyone> => {
    const { data, complete } = await allPages((cursor) => api.users.requests(cursor, here), MOST);
    // One that arrives while this reads moves the others on, to where they are read again.
    const requests = [...new Map(data.map((request) => [request.id, request])).values()];
    const ids = requests.map((request) => request.id);
    const [people, insights] = await Promise.all([
      api.users.people(ids, here),
      // Everything but the age of an account can be shown without these.
      Promise.all(ids.map(async (id) => [id, await api.users.insight(id).catch(quietly)] as const)),
    ]);
    const names = new Map(people.map((person) => [person.id, person]));
    const known = new Map(insights);
    const senders = requests.flatMap((request) => {
      const person = names.get(request.id);
      return person ? [{ ...person, ...request, created: known.get(request.id)?.created ?? null }] : [];
    });
    return { senders, complete };
  };

  /** Roblox names it on its own cards. Here it follows, because the list does not wait for all of the names. */
  const experience = (universe: number) => {
    const link = h('a');
    void api.experiences
      .get(universe)
      .catch(quietly)
      .then((found) => {
        if (!found) return link.remove();
        link.href = `/games/${found.rootPlaceId}/experience`;
        link.textContent = found.name;
      });
    return link;
  };

  const row = ({ id, name, displayName, ...sender }: Sender) =>
    h(
      'article',
      { class: 'rn-row rn-person' },
      picture(api.thumbnails.get('AvatarHeadShot', id), 'round'),
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/users/${id}/profile` }, displayName),
        h('p', {}, `@${name}`),
        h(
          'div',
          { class: 'rn rn-stranger' },
          factsOf(sender),
          sentOf({ id, ...sender }),
          sender.universe !== null && experience(sender.universe),
        ),
      ),
    );

  let filter: Show = 'all';
  let order: Order = 'original';
  let everyone: Promise<Everyone> | null = null;
  let reading = new AbortController();
  const results = h('div');
  // Only its words change, because screen readers do not read out a count that is new as a whole.
  const count = h('p', { class: 'rn-note', role: 'status' });
  const show = ({ senders, complete }: Everyone) => {
    const visible = sortRequests(senders.filter(FILTERS[filter]), order);
    count.textContent = plural('requestsFound', senders.length, full(visible.length));
    return [
      !complete && h('p', { class: 'rn-note' }, t('requestsFirst', full(senders.length))),
      visible.length > 0 ? moreList(visible, row, 30, 'rn-rows') : empty(t('nothingMatches')),
    ];
  };

  /** Roblox's cards for all requests in its order, and otherwise a list of our own of all of them. */
  const arrange = () => {
    const own = filter !== 'all' || order !== 'original';
    choice.classList.toggle('rn-own-list', own);
    if (!own) {
      // What was read is forgotten, because requests can be answered in the meantime.
      reading.abort();
      reading = new AbortController();
      everyone = null;
      count.textContent = '';
      fill(results);
      return;
    }
    const here = AbortSignal.any([signal, reading.signal]);
    void loadInto({
      into: results,
      signal: here,
      load: () => {
        everyone ??= readAll(here).catch((error: unknown) => {
          everyone = null;
          throw error;
        });
        return everyone;
      },
      show,
    });
  };

  const sorting = select(
    t('sort'),
    (['original', 'newest', 'oldest'] as const).map((value) => ({ value, label: t(`sort_${value}`) })),
    order,
    (value) => {
      order = value;
      arrange();
    },
  );
  const filtering = select(
    t('filter'),
    (['all', 'mutual', 'old', 'week', 'year'] as const).map((value) => ({ value, label: t(`requests_${value}`) })),
    filter,
    (value) => {
      filter = value;
      // "All requests" is the way back to Roblox's own.
      if (value === 'all') {
        order = 'original';
        (sorting.querySelector('select') as HTMLSelectElement).value = order;
      }
      arrange();
    },
  );
  const choice = h(
    'div',
    { class: 'rn rn-request-filter' },
    h('div', { class: 'rn-toolbar' }, filtering, sorting),
    count,
    results,
  );

  let offered: Element | null = null;
  each('li.avatar-card', (card) => {
    follow(card, async (id, here) => {
      const caption = card.querySelector('.avatar-card-caption');
      if (!caption || !card.querySelector('.accept-friend')) return;
      const list = card.parentElement as Element;
      if (offered !== list) {
        offered = list;
        place(choice, 'before', list);
      }
      const [found, request] = await Promise.all([about(api, id, signal), requestOf(id, MOST).catch(quietly)]);
      if ((!found && !request) || here.aborted) return;
      const line = h('div', { class: 'rn rn-stranger' }, found && factsOf(found), request && sentOf(request));
      const remove = place(line, 'append', caption);
      here.addEventListener('abort', remove);
    });
  });
};
