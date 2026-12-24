import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { loadInto, moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { shelf } from '../../ui/shelf.ts';
import { experienceMeta } from './meta.ts';

/** Which of your friends have played this. Roblox no longer says when. */
export const friendsPlayed: Run<'friendsPlayed'> = async (context) => {
  const { api, signal, place, first } = context;
  const anchor = await first('.game-calls-to-action');
  const me = currentUser();
  if (!me) return;
  const { universeId } = await experienceMeta(context);
  const friends = await api.users.whoPlayed(me, universeId, signal).catch((error) => {
    // Nice to know, and not worth a complaint when Roblox is busy.
    if (error instanceof ApiError) return [];
    throw error;
  });
  if (friends.length === 0) return;

  const show = () => {
    const list = h('div');
    openDialog(t('friendsPlayed'), list, signal, 'rn-friends-played');
    void loadInto({
      into: list,
      signal,
      load: () => api.users.people(friends, signal),
      show: (people) =>
        moreList(
          people,
          (person) =>
            h(
              'article',
              { class: 'rn-row' },
              picture(api.thumbnails.get('AvatarHeadShot', person.id), 'round'),
              h(
                'div',
                { class: 'rn-row-text' },
                h('a', { href: `/users/${person.id}/profile` }, person.displayName),
                h('p', {}, `@${person.name}`),
              ),
            ),
          20,
          'rn-rows',
        ),
    });
  };
  shelf(
    place,
    anchor,
    button({ label: plural('friendsPlayedCount', friends.length), icon: 'users', size: 'small', onClick: show }),
  );
};
