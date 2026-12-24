import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { ApiError, together } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { empty, loadInto, panel } from '../../ui/layout.ts';
import { people } from '../../ui/people.ts';
import { ITEM_ANCHOR, type ItemPage } from './facts.ts';

/** Which of your friends own an item. It takes one question for each friend, so it waits for a press. */
export const friendsOwn: Run<'friendsOwn'> = async ({ api, page, signal, place, first }) => {
  const { id, type } = page as ItemPage;
  const anchor = await first(ITEM_ANCHOR);
  const me = currentUser();
  if (!me) return;
  const { root, body } = panel(t('friendsOwn'), 'friends-own');

  /** Who owns it, null for whom it is hidden. Kept, so that trying again carries on where it stopped. */
  const known = new Map<number, boolean | null>();
  let progress: HTMLProgressElement;

  const load = async (signal: AbortSignal) => {
    const friends = await api.users.friends(me, signal);
    progress.max = friends.length;
    await Promise.all(
      friends.map(async (friend) => {
        if (!known.has(friend)) {
          const owns = await api.users.owns(friend, type, id, signal).catch((error) => {
            // Many people keep their inventory private. That must not stop the rest.
            if (!(error instanceof ApiError && (error.kind === 'forbidden' || error.kind === 'missing'))) throw error;
            return null;
          });
          known.set(friend, owns);
        }
        progress.value++;
      }),
    );
    const owners = friends.filter((friend) => known.get(friend));
    const hidden = friends.filter((friend) => known.get(friend) === null).length;
    return { friends: friends.length, hidden, owners: await api.users.people(owners, signal) };
  };
  const look = () => {
    void loadInto({
      into: body,
      signal,
      waiting: () => {
        progress = h('progress', { class: 'rn-progress', value: 0, 'aria-label': t('loading') });
        return progress;
      },
      load: () => together(signal, load),
      show: ({ friends, hidden, owners }) => [
        owners.length > 0 && h('p', { class: 'rn-note' }, plural('friendsOwnCount', owners.length, full(friends))),
        owners.length > 0 ? people(api, owners) : empty(t('noFriendOwns')),
        hidden > 0 && h('p', { class: 'rn-note' }, plural('inventoriesHidden', hidden)),
      ],
    });
  };
  fill(body, button({ label: t('friendsOwnLook'), icon: 'users', onClick: look }));
  place(root, 'before', anchor);
};
