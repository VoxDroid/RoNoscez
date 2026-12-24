import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { empty, moreList, panel, pill } from '../../ui/layout.ts';

interface Friend {
  id: number;
  name: string;
}

interface Change extends Friend {
  gone: boolean;
  at: number;
}

export interface Snapshot {
  userId: number;
  friends: Friend[];
  changes: Change[];
}

const KEPT = 200;

/** Compares two lists. The first look at a list has nothing to compare with. */
export function compare(
  before: Snapshot | null,
  userId: number,
  ids: readonly number[],
  names: ReadonlyMap<number, string>,
  now: number,
): Snapshot {
  const known = before?.userId === userId ? before : null;
  const old = new Map(known?.friends.map((friend) => [friend.id, friend.name]));
  const nameOf = (id: number) => names.get(id) ?? old.get(id) ?? String(id);
  const current = new Set(ids);
  const changes: Change[] = known
    ? [
        ...known.friends.filter((friend) => !current.has(friend.id)).map((friend) => ({ ...friend, gone: true, at: now })),
        ...ids.filter((id) => !old.has(id)).map((id) => ({ id, name: nameOf(id), gone: false, at: now })),
      ]
    : [];
  return {
    userId,
    friends: ids.map((id) => ({ id, name: nameOf(id) })),
    changes: [...changes, ...(known?.changes ?? [])].slice(0, KEPT),
  };
}

export const friendWatch: Run<'friendWatch'> = async ({ api, vault, page, signal, place, first }) => {
  const userId = currentUser();
  if (!userId) return;
  const ids = await api.users.friends(userId, signal);
  const before = await vault.friends.get();
  const old = new Set(before?.userId === userId ? before.friends.map((friend) => friend.id) : []);
  // An empty answer after a full list is an outage, not everyone leaving at once.
  if (ids.length === 0 && old.size > 1) return;
  const names = await api.users.names(
    ids.filter((id) => !old.has(id)),
    signal,
  );
  const now = Date.now();
  const saved = await vault.friends.update((latest) => compare(latest, userId, ids, names, now));
  if (page.kind !== 'friends') return;

  const { root, body } = panel(t('friendChanges'), 'friend-changes');
  const row = (change: Change) =>
    h(
      'article',
      { class: 'rn-row' },
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/users/${change.id}/profile` }, `@${change.name}`),
        h('p', { title: moment(change.at) }, ago(change.at)),
      ),
      change.gone ? pill(t('friendGone'), 'close') : pill(t('friendNew'), 'check'),
    );
  const changes = saved?.changes ?? [];
  fill(body, changes.length > 0 ? moreList(changes, row, 5, 'rn-rows') : empty(t('noFriendChanges'), 'users'));
  place(root, 'before', await first('#friends-web-app'));
};
