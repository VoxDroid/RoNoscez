import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, moment, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import { isOnline, type Seen, sighting } from '../../core/online.ts';
import type { Context, Run } from '../../core/runtime.ts';
import { eye } from '../../ui/eye.ts';
import { facts } from '../../ui/layout.ts';
import { peek, type Show } from '../../ui/peek.ts';
import { picture } from '../../ui/picture.ts';
import { openness } from './online.ts';

/** Roblox's menu and header lead to yourself. */
const LINK = 'a[href*="/users/"]';
const OWN = '.left-nav, #header, #navigation-container';
const TILE = '.friends-carousel-tile';

export interface PersonLink {
  link: HTMLAnchorElement;
  id: number;
  tile?: Element | undefined;
}

/** The person that a link leads to, or null. */
export function personAt(target: EventTarget | null): PersonLink | null {
  if (!(target instanceof Element)) return null;
  // A friend on Home has a link on the picture and one on the name. They are one thing to look at.
  const tile = target.closest(TILE) ?? undefined;
  const link = tile ? tile.querySelector<HTMLAnchorElement>(LINK) : target.closest<HTMLAnchorElement>(LINK);
  const id = Number(/\/users\/(\d+)\/profile\/?$/.exec(link?.pathname ?? '')?.[1]);
  return link && Number.isSafeInteger(id) && id > 0 && !link.closest(OWN) ? { link, id, tile } : null;
}

/** Whether a friend is there now, or when that was. The same words as on a profile. */
function presence(seen: Seen, me: number, id: number): HTMLElement {
  const person = sighting(seen, me, id);
  const now = person !== undefined && isOnline(seen, person, Date.now());
  return h(
    'p',
    { class: `rn-peek-presence ${now ? 'rn-good' : ''}` },
    eye(openness(person, now), 16),
    h(
      'span',
      {},
      now ? t('onlineNow') : person ? t('lastOnline', ago(person.at)) : t('notSeen'),
      person?.game && h('small', {}, now ? person.game : t('lastPlaying', person.game)),
      person && !now && h('small', {}, moment(person.at)),
    ),
  );
}

/** What the page itself already shows of somebody, which is there before Roblox answers. */
function already(inside: Element): { name: string; face: string | undefined } {
  const pictures = [...inside.querySelectorAll('img')].map(({ src }) => src);
  return {
    name: inside.querySelector('[data-testid="friends-carousel-tile-labels"] .text-truncate-end')?.textContent?.trim() ?? '',
    face: pictures.find((src) => /^https:\/\/\w+\.rbxcdn\.com\/.*AvatarHeadshot/i.test(src)),
  };
}

/** Runs when the answer is there, with null when there is none. */
const answered = <T>(answer: Promise<T>, then: (value: T | null) => void): Promise<void> => answer.catch(() => null).then(then);

interface Person {
  id: number;
  /** The part of the page that is about them. */
  from: Element;
  /** Whether Roblox itself says that they play right now, right next to this. */
  playing?: boolean;
}

/** Everything about a person in one card: at once what is known here, and the rest when Roblox answers. */
async function person(
  { api, isOn, signal }: Context<'personPeek'>,
  known: Promise<Seen>,
  { id, from, playing = false }: Person,
  show: Show,
): Promise<void> {
  const me = currentUser();
  // Undefined is on its way, and null is not coming.
  let user: Awaited<ReturnType<typeof api.users.get>> | null | undefined;
  let counts: Awaited<ReturnType<typeof api.users.counts>> | null | undefined;
  let insight: Awaited<ReturnType<typeof api.users.insight>> | undefined;
  const asked = [
    answered(api.users.get(id, signal), (value) => (user = value)),
    answered(api.users.counts(id, signal), (value) => (counts = value)),
    answered(me ? api.users.insight(id) : Promise.resolve(null), (value) => (insight = value)),
  ];
  const seen = await known;
  const friend = me ? sighting(seen, me, id) : undefined;
  const { name, face } = already(from);

  const value = <T>(source: T | null | undefined, read: (source: T) => string) =>
    source ? read(source) : source === null ? '–' : h('span', { class: 'rn-wait' });
  const title = h('strong');
  const handle = h('p');
  const more = h('div');
  const update = () => {
    fill(title, (!user && name) || value(user, ({ displayName }) => displayName));
    fill(handle, user !== null && value(user, ({ name: short }) => `@${short}`));
    const isFriend = me && (insight?.friendsSince || friend);
    fill(more, [
      isFriend && !playing && isOn('lastOnline') && presence(seen, me, id),
      facts(
        { label: t('joined'), value: value(user, ({ created }) => day(created)) },
        { label: t('friends'), value: value(counts, ({ friends }) => full(friends)) },
        { label: t('followers'), value: value(counts, ({ followers }) => short(followers)) },
        insight?.friendsSince || (friend && insight === undefined)
          ? { label: t('friendsSinceLabel'), value: value(insight, ({ friendsSince }) => day(friendsSince as number)) }
          : null,
        insight?.mutual.length ? { label: t('mutualFriends'), value: full(insight.mutual.length) } : null,
      ),
    ]);
    show();
  };
  update();
  show([
    h(
      'div',
      { class: 'rn-peek-person' },
      picture(face ?? api.thumbnails.get('AvatarHeadShot', id), 'round'),
      h('div', {}, title, handle),
    ),
    more,
  ]);
  await Promise.all(asked.map((answer) => answer.then(update)));
  if (!user && !counts && !friend) throw new Error('Nothing is known about them');
}

/** The menu that Roblox opens under a friend on Home, with its buttons. */
const MENU = '.friend-tile-dropdown';
/** Someone who passes over a row of friends does not want to see all of them. */
export const REST = 70;

/** A small window about a person, without opening their profile. */
export const personPeek: Run<'personPeek'> = (context) => {
  const { vault, signal, each } = context;
  // Kept at hand: reading it again for every card would make each of them late.
  let known = vault.seen.get();
  vault.seen.onChange((seen) => {
    known = Promise.resolve(seen);
  }, signal);
  // One listener for all of them: Roblox makes a new menu each time the pointer comes to a friend.
  signal.addEventListener('abort', () => {
    for (const card of document.querySelectorAll('.rn-peek-in')) card.remove();
  });
  // A friend on Home already has a menu of Roblox. Two windows would be in each other's way, so this goes into it.
  // It is somewhere else in the page and does not say whose it is, but it opens for the friend that the pointer came to.
  let over: Element | null = null;
  document.addEventListener(
    'pointerover',
    ({ target }) => {
      over = (target instanceof Element && target.closest(TILE)) || over;
    },
    { signal, passive: true, capture: true },
  );
  each(MENU, async (menu) => {
    const tile = over;
    const found = personAt(tile);
    if (!tile || !found) return;
    // On the way over many friends, nothing appears and nothing is worked out. It would only trail behind the pointer.
    menu.classList.add('rn-resting');
    await new Promise((resolve) => setTimeout(resolve, REST));
    menu.classList.remove('rn-resting');
    if (!menu.isConnected || signal.aborted) return;
    const card = h('div', { class: 'rn rn-peek-in' });
    const playing = menu.querySelector('.friend-presence-info') !== null;
    menu.prepend(card);
    // The buttons of Roblox still work when nothing is known.
    await person(context, known, { id: found.id, from: tile, playing }, (content) => content && fill(card, content)).catch(() =>
      card.remove(),
    );
  });
  peek(
    {
      find: personAt,
      draw: async ({ id, link, tile }, show) => {
        if (tile && document.querySelector(MENU)) return;
        await person(context, known, { id, from: tile ?? link }, show);
      },
    },
    signal,
  );
};
