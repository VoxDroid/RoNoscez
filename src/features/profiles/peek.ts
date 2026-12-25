import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, moment, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import { isOnline, type Seen, sighting } from '../../core/online.ts';
import type { Run } from '../../core/runtime.ts';
import { eye } from '../../ui/eye.ts';
import { facts } from '../../ui/layout.ts';
import { peek } from '../../ui/peek.ts';
import { picture } from '../../ui/picture.ts';
import { openness } from './online.ts';

/** Roblox's menu and header lead to yourself. */
const LINK = 'a[href*="/users/"]';
const OWN = '.left-nav, #header, #navigation-container';

export interface PersonLink {
  link: HTMLAnchorElement;
  id: number;
  tile?: Element | undefined;
}

/** The person that a link leads to, or null. */
export function personAt(target: EventTarget | null): PersonLink | null {
  if (!(target instanceof Element)) return null;
  // A friend on Home has a link on the picture and one on the name. They are one thing to look at.
  const tile = target.closest('.friends-carousel-tile') ?? undefined;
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
function already({ link, tile }: PersonLink): { name: string; face: string | undefined } {
  const inside = tile ?? link;
  const pictures = [...inside.querySelectorAll('img')].map(({ src }) => src);
  return {
    name: inside.querySelector('.friends-carousel-display-name')?.textContent?.trim() ?? '',
    face: pictures.find((src) => /^https:\/\/\w+\.rbxcdn\.com\/.*AvatarHeadshot/i.test(src)),
  };
}

/** Runs when the answer is there, with null when there is none. */
const answered = <T>(answer: Promise<T>, then: (value: T | null) => void): Promise<void> => answer.catch(() => null).then(then);

/** A small window about a person, without opening their profile. */
export const personPeek: Run<'personPeek'> = ({ api, vault, isOn, signal }) =>
  peek(
    {
      find: personAt,
      draw: async (card, show) => {
        const { id } = card;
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
        const seen = await vault.seen.get();
        const friend = me ? sighting(seen, me, id) : undefined;
        const { name, face } = already(card);

        const value = <T>(from: T | null | undefined, read: (from: T) => string) =>
          from ? read(from) : from === null ? '–' : h('span', { class: 'rn-wait' });
        const title = h('strong');
        const handle = h('p');
        const more = h('div');
        const update = () => {
          fill(title, (!user && name) || value(user, ({ displayName }) => displayName));
          fill(handle, user !== null && value(user, ({ name: known }) => `@${known}`));
          const isFriend = me && (insight?.friendsSince || friend);
          fill(more, [
            isFriend && isOn('lastOnline') && presence(seen, me, id),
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
            picture(face ? Promise.resolve(face) : api.thumbnails.get('AvatarHeadShot', id), 'round'),
            h('div', {}, title, handle),
          ),
          more,
        ]);
        await Promise.all(asked.map((answer) => answer.then(update)));
        if (!user && !counts && !friend) throw new Error('Nothing is known about them');
      },
    },
    signal,
  );
