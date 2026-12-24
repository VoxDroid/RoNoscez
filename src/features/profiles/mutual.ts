import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { shelf } from '../../ui/shelf.ts';

/** The friends you share with somebody. */
export const mutualFriends: Run<'mutualFriends'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.user-profile-header');
  const me = currentUser();
  if (!me || me === id) return;
  const friends = await api.users.mutual(id, signal);
  if (friends.length === 0) return;
  const show = () =>
    openDialog(
      t('mutualFriends'),
      moreList(
        friends,
        (friend) =>
          h(
            'article',
            { class: 'rn-row' },
            picture(api.thumbnails.get('AvatarHeadShot', friend.id), 'round'),
            h(
              'div',
              { class: 'rn-row-text' },
              h('a', { href: `/users/${friend.id}/profile` }, friend.displayName),
              h('p', {}, `@${friend.name}`),
            ),
          ),
        20,
        'rn-rows',
      ),
      signal,
      'rn-mutual',
    );
  const open = button({ label: plural('mutualCount', friends.length), icon: 'users', size: 'small', onClick: show });
  shelf(place, header, open);
};
