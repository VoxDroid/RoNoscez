import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { askFriends } from '../../ui/friends.ts';
import { empty } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { people } from '../../ui/people.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** Which of your friends are in a community, and as what. One question for each friend, so it waits for a press. */
export const communityFriends: Run<'communityFriends'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.group-profile-header');
  const me = currentUser();
  if (!me) return;
  const known = new Map<number, string | null>();
  const show = () => {
    const body = h('div');
    const closing = new AbortController();
    openDialog(t('communityFriends'), body, signal).addEventListener('close', () => closing.abort());
    askFriends({
      into: body,
      api,
      me,
      known,
      signal: AbortSignal.any([signal, closing.signal]),
      ask: async (friend, here) =>
        (await api.users.communities(friend, here)).find((community) => community.id === id)?.role ?? '',
      show: (found, friends) =>
        found.length > 0
          ? [
              h('p', { class: 'rn-note' }, plural('friendsInCount', found.length, full(friends))),
              people(api, found, (person) => String(known.get(person.id))),
            ]
          : empty(t('noFriendIn')),
    });
  };
  shelf(
    place,
    header,
    at('friendsInside', button({ label: t('communityFriends'), icon: 'users', size: 'small', onClick: show })),
  );
};
