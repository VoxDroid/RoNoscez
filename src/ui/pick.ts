import type { Api } from '../api/index.ts';
import type { Person } from '../api/users.ts';
import { fill, h } from '../core/dom.ts';
import { full } from '../core/format.ts';
import { t } from '../core/i18n.ts';
import { searchBox } from './controls.ts';
import { empty, loadInto, moreList } from './layout.ts';
import { openDialog } from './overlays.ts';
import { picture } from './picture.ts';

/** Lets somebody choose one of their friends. */
export function pickFriend(api: Api, me: number, title: string, signal: AbortSignal, chosen: (friend: Person) => void): void {
  const body = h('div');
  const closing = new AbortController();
  const here = AbortSignal.any([signal, closing.signal]);
  const dialog = openDialog(title, body, signal);
  dialog.addEventListener('close', () => closing.abort());
  void loadInto({
    into: body,
    signal: here,
    load: async () => {
      const people = await api.users.people(await api.users.friends(me, here), here);
      return people.sort((a, b) => a.displayName.localeCompare(b.displayName));
    },
    show: (friends) => {
      if (friends.length === 0) return empty(t('noFriendsYet'));
      const list = h('div');
      const count = h('p', { class: 'rn-note', role: 'status' });
      const row = (friend: Person) =>
        h(
          'button',
          {
            type: 'button',
            class: 'rn-row rn-person',
            onClick: () => {
              dialog.close();
              chosen(friend);
            },
          },
          picture(api.thumbnails.get('AvatarHeadShot', friend.id), 'round'),
          h('span', { class: 'rn-row-text' }, h('strong', {}, friend.displayName), h('small', {}, `@${friend.name}`)),
        );
      const draw = (text: string) => {
        const fitting = friends.filter(({ name, displayName }) => `${displayName}\n@${name}`.toLowerCase().includes(text));
        count.textContent = t('foundOf', full(fitting.length), full(friends.length));
        fill(list, fitting.length > 0 ? moreList(fitting, row, 30, 'rn-rows') : empty(t('nothingMatches')));
      };
      draw('');
      const search = searchBox(t('searchFriends'), (text) => draw(text.toLowerCase()));
      // It was not there yet when the window opened.
      queueMicrotask(() => search.querySelector('input')?.focus());
      return [h('div', { class: 'rn-toolbar' }, search), count, list];
    },
  });
}
