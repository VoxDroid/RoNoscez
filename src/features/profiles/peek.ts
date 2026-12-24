import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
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
      now ? t('onlineNow') : person ? `${t('lastOnline', ago(person.at))} · ${moment(person.at)}` : t('notSeen'),
      person?.game && h('small', {}, now ? person.game : t('lastPlaying', person.game)),
    ),
  );
}

/** A small window about a person, without opening their profile. */
export const personPeek: Run<'personPeek'> = ({ api, vault, isOn, signal }) =>
  peek(
    {
      find: personAt,
      draw: async ({ id }) => {
        const me = currentUser();
        const [user, counts, insight, seen] = await Promise.all([
          api.users.get(id, signal),
          api.users.counts(id, signal),
          me ? api.users.insight(id).catch(() => null) : null,
          vault.seen.get(),
        ]);
        const isFriend = me && (insight?.friendsSince || sighting(seen, me, id));
        return [
          h(
            'div',
            { class: 'rn-peek-person' },
            picture(api.thumbnails.get('AvatarHeadShot', id), 'round'),
            h('div', {}, h('strong', {}, user.displayName), h('p', {}, `@${user.name}`)),
          ),
          isFriend && isOn('lastOnline') && presence(seen, me, id),
          facts(
            { label: t('joined'), value: day(user.created) },
            { label: t('friends'), value: full(counts.friends) },
            { label: t('followers'), value: short(counts.followers) },
            insight?.mutual.length ? { label: t('mutualFriends'), value: full(insight.mutual.length) } : null,
            insight?.friendsSince ? { label: t('friendsSinceLabel'), value: day(insight.friendsSince) } : null,
          ),
        ];
      },
    },
    signal,
  );
