import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { askFriends } from '../../ui/friends.ts';
import { empty } from '../../ui/layout.ts';
import { people } from '../../ui/people.ts';
import { ITEM_ANCHOR, type ItemPage } from './facts.ts';
import { ownersPanel } from './panels.ts';

/** Which of your friends own an item. It takes one question for each friend, so it waits for a press. */
export const friendsOwn: Run<'friendsOwn'> = async ({ api, page, signal, place, first }) => {
  const { id, type } = page as ItemPage;
  const anchor = await first(ITEM_ANCHOR);
  const me = currentUser();
  if (!me) return;
  const { body, actions } = ownersPanel(place, anchor, t('itemOwners'));
  const answer = h('div');
  const part = h('div', { class: 'rn-friends-own', hidden: true }, h('h3', {}, t('friendsOwn')), answer);
  const look = () => {
    start.hidden = true;
    part.hidden = false;
    askFriends({
      into: answer,
      api,
      me,
      signal,
      known: new Map<number, boolean | null>(),
      ask: (friend, here) => api.users.owns(friend, type, id, here),
      show: (owners, friends) =>
        owners.length > 0
          ? [h('p', { class: 'rn-note' }, plural('friendsOwnCount', owners.length, full(friends))), people(api, owners)]
          : empty(t('noFriendOwns')),
    });
  };
  const start = button({ label: t('friendsOwnLook'), icon: 'users', size: 'small', onClick: look });
  place(start, 'prepend', actions);
  place(part, 'prepend', body);
};
