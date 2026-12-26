import { currentUser, type Presence } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { look, noteMore, presentOf, sighting } from '../../core/online.ts';
import { tellRoblox } from '../../core/presence.ts';
import type { Run } from '../../core/runtime.ts';

/** While somebody looks at the page. Roblox itself asks more than this just for opening it. */
export const EVERY = 30_000;
/** Going back and forth between tabs is no reason to ask each time. */
const PAUSE = 10_000;
/** How often Roblox is told the same thing when its icon does not follow. */
const TRIES = 3;
/** Roblox shows this much of a name below a friend. */
const LENGTH = 15;

/** What Roblox calls its icon for each kind. Offline has none, and of others nothing is known. */
const ICONS: Record<number, string | undefined> = { 0: '', 1: 'online', 2: 'game', 3: 'studio' };

const iconOf = (card: Element) =>
  Object.values(ICONS).find((name) => name && card.querySelector(`.avatar-status .icon-${name}`)) ?? '';

/** Whether a card of Roblox shows another icon than it should, or another experience. */
const isStale = (card: Element, { userPresenceType, gameId, lastLocation }: Presence) => {
  const icon = ICONS[userPresenceType];
  if (icon === undefined || !card.querySelector('.avatar-status')) return false;
  return iconOf(card) !== icon || (gameId !== null && !card.textContent.includes(lastLocation.slice(0, LENGTH).trim()));
};

/** Which experience, and which server of it, because Roblox's menu joins that one. */
const signature = ({ userPresenceType, rootPlaceId, gameId, lastLocation }: Presence) =>
  [userPresenceType, rootPlaceId, gameId, lastLocation].join('|');

/** The icons of your friends follow what they do, without loading the page again. */
export const liveFriends: Run<'liveFriends'> = async ({ api, vault, isOn, signal, each, follow, first }) => {
  await first('body');
  const me = currentUser();
  if (!me) return;
  /** The cards on the page, by who they are about. */
  const cards = new Map<number, Set<Element>>();
  /** What Roblox's page was told last, and how often. */
  const told = new Map<number, { what: string; times: number }>();
  const known = new Map<number, Presence>();

  /** Our own tiles, for favorites that Roblox leaves out, show it as Roblox's do. */
  const draw = (tile: Element, person: Presence) => {
    const icon = ICONS[person.userPresenceType];
    const [picture, labels] = tile.querySelectorAll('a');
    if (!picture || !labels) return;
    const status = picture.querySelector('.avatar-status') ?? picture.appendChild(h('div', { class: 'avatar-status' }));
    fill(status, icon && h('span', { class: `${icon} icon-${icon}`, title: person.lastLocation }));
    labels.querySelector('.rn-friend-game')?.remove();
    const { gameId, lastLocation: name } = person;
    if (gameId && name) {
      const short = name.length > LENGTH ? `${name.slice(0, LENGTH)}...` : name;
      labels.firstElementChild?.after(h('span', { class: 'rn-friend-game', title: name }, short));
    }
  };

  let last = 0;
  const update = async () => {
    if (document.visibilityState !== 'visible' || cards.size === 0) return;
    last = Date.now();
    const people = await api.users.presences([...cards.keys()], signal);
    const news: Presence[] = [];
    for (const person of people) {
      const what = signature(person);
      const before = told.get(person.userId);
      const here = [...(cards.get(person.userId) ?? [])];
      known.set(person.userId, person);
      for (const card of here) if (card.matches('.rn')) draw(card, person);
      const theirs = here.filter((card) => !card.matches('.rn'));
      const stale = theirs.some((card) => isStale(card, person));
      if (before?.what === what) {
        if (!stale || before.times >= TRIES) continue;
        before.times++;
      } else {
        told.set(person.userId, { what, times: 1 });
        // The first answer is only news where Roblox shows something else.
        if (!before && !stale) continue;
      }
      if (theirs.length > 0) news.push(person);
    }
    if (news.length > 0) {
      tellRoblox(news);
      // The other rows and times come from there. They would be up to two minutes behind.
      if (isOn('lastOnline')) await look(api, vault, me, signal, EVERY - PAUSE);
    }
    if (!isOn('lastOnline')) return;
    // Roblox's list of who is online leaves some out, and then the icon and the time beside it would not agree.
    const seen = await vault.seen.get();
    const left = people.filter(
      ({ userId, userPresenceType }) => userPresenceType > 0 && sighting(seen, me, userId)?.at !== seen.at,
    );
    if (left.length > 0) await vault.seen.update((now) => noteMore(now, me, left.map(presentOf)));
  };
  /** Nobody asked for these answers, so when Roblox is busy nothing is said about it. The next round tries again. */
  const quietly = () => update().catch(() => undefined);

  let waiting = false;
  each('.friends-carousel-tile, li.avatar-card', (card) =>
    follow(card, (id, here) => {
      const mine = cards.get(id) ?? new Set();
      cards.set(id, mine.add(card));
      here.addEventListener('abort', () => {
        mine.delete(card);
        if (mine.size === 0) cards.delete(id);
      });
      // Roblox has just asked about its own.
      if (!card.matches('.rn')) return;
      const person = known.get(id);
      if (person) draw(card, person);
      if (person || waiting) return;
      waiting = true;
      setTimeout(() => {
        waiting = false;
        if (!signal.aborted) void quietly();
      }, 500);
    }),
  );
  const timer = setInterval(quietly, EVERY);
  signal.addEventListener('abort', () => {
    clearInterval(timer);
    for (const part of document.querySelectorAll('.rn-friend-tile :is(.avatar-status, .rn-friend-game)')) part.remove();
  });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (Date.now() - last >= PAUSE) void quietly();
    },
    { signal },
  );
};
