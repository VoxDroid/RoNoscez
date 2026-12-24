import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { day, full, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { facts } from '../../ui/layout.ts';
import { peek } from '../../ui/peek.ts';
import { picture } from '../../ui/picture.ts';

/** Roblox's menu and header lead to yourself. */
const OWN = '.left-nav, #header, #navigation-container';

export interface PersonLink {
  link: HTMLAnchorElement;
  id: number;
}

/** The person that a link leads to, or null. */
export function personAt(target: EventTarget | null): PersonLink | null {
  if (!(target instanceof Element)) return null;
  const link = target.closest<HTMLAnchorElement>('a[href*="/users/"]');
  const id = Number(/\/users\/(\d+)\/profile\/?$/.exec(link?.pathname ?? '')?.[1]);
  return link && Number.isSafeInteger(id) && id > 0 && !link.closest(OWN) ? { link, id } : null;
}

/** A small window about a person, without opening their profile. */
export const personPeek: Run<'personPeek'> = ({ api, signal }) =>
  peek(
    {
      find: personAt,
      draw: async ({ id }) => {
        const [user, counts, insight] = await Promise.all([
          api.users.get(id, signal),
          api.users.counts(id, signal),
          currentUser() ? api.users.insight(id).catch(() => null) : null,
        ]);
        return [
          h(
            'div',
            { class: 'rn-peek-person' },
            picture(api.thumbnails.get('AvatarHeadShot', id), 'round'),
            h('div', {}, h('strong', {}, user.displayName), h('p', {}, `@${user.name}`)),
          ),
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
