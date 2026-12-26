import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { promote } from '../../core/vault.ts';
import { empty, moreList, panel, pill } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { stack } from '../../ui/stack.ts';

interface Friend {
  id: number;
  name: string;
}

interface Change extends Friend {
  gone: boolean;
  at: number;
  /** The name from before, when what changed is the name. */
  was?: string;
}

export interface Snapshot {
  userId: number;
  at: number;
  /** Whether the names are as new as the list. Those from before 0.3.0 can be years old. */
  named: boolean;
  friends: Friend[];
  changes: Change[];
}

const KEPT = 200;
const ACCOUNTS = 10;
/** Home is opened often, and a long list takes many requests to read. */
const PAUSE = 30 * 60_000;

/** Compares two lists. The first look at a list has nothing to compare with. */
export function compare(
  known: Snapshot | null,
  userId: number,
  ids: readonly number[],
  names: ReadonlyMap<number, string>,
  now: number,
): Snapshot {
  const old = new Map(known?.friends.map((friend) => [friend.id, friend.name]));
  const nameOf = (id: number) => names.get(id) ?? old.get(id) ?? String(id);
  const current = new Set(ids);
  const renamed = (id: number): Change[] => {
    const [was, name] = [old.get(id), nameOf(id)];
    // A number stands in for a name that could not be looked up, and was never a name.
    return !known?.named || was === undefined || was === name || was === String(id)
      ? []
      : [{ id, name, was, gone: false, at: now }];
  };
  const changes: Change[] = known
    ? [
        ...known.friends.filter((friend) => !current.has(friend.id)).map((friend) => ({ ...friend, gone: true, at: now })),
        ...ids.filter((id) => !old.has(id)).map((id) => ({ id, name: nameOf(id), gone: false, at: now })),
        ...ids.flatMap(renamed),
      ]
    : [];
  return {
    userId,
    at: now,
    named: true,
    friends: ids.map((id) => ({ id, name: nameOf(id) })),
    changes: [...changes, ...(known?.changes ?? [])].slice(0, KEPT),
  };
}

export const friendWatch: Run<'friendWatch'> = async ({ api, vault, page, signal, place, first }) => {
  await first('body');
  const userId = currentUser();
  if (!userId || (page.kind === 'friends' && page.id !== null && page.id !== userId)) return;
  const mine = (all: readonly Snapshot[]) => all.find((entry) => entry.userId === userId) ?? null;
  const before = mine(await vault.friends.get());
  if (page.kind !== 'friends' && before && Date.now() - before.at < PAUSE) return;

  const ids = await api.users.friends(userId, signal);
  const old = new Set(before?.friends.map((friend) => friend.id));
  // An empty answer after a full list is an outage, not everyone leaving at once.
  if (ids.length === 0 && old.size > 1) return;
  // All of them, because a friend can take another name.
  const names = await api.users.names(ids, signal);
  const now = Date.now();
  const next = (saved: Snapshot[]) =>
    promote(saved, compare(mine(saved), userId, ids, names, now), (entry) => entry.userId === userId, ACCOUNTS);
  // What changed can be shown also when it cannot be saved. Then it is found again next time.
  const all = await vault.friends.update(next).catch(async () => next(await vault.friends.get()));
  const { changes } = mine(all) as Snapshot;
  if (page.kind !== 'friends') return;

  const { root, body } = panel(t('friendChanges'), 'friend-changes');
  const row = (change: Change) =>
    h(
      'article',
      { class: 'rn-row' },
      picture(api.thumbnails.get('AvatarHeadShot', change.id), 'round'),
      h(
        'div',
        { class: 'rn-row-text' },
        h(
          'a',
          { href: `/users/${change.id}/profile`, class: change.was !== undefined && 'rn-renamed' },
          change.was ? t('nowCalled', `@${change.was}`, `@${change.name}`) : `@${change.name}`,
        ),
        h('p', { title: moment(change.at) }, ago(change.at)),
      ),
      // A new name says by itself what happened, and needs the room.
      change.was === undefined && (change.gone ? pill(t('friendGone'), 'close') : pill(t('friendNew'), 'check')),
    );
  fill(body, changes.length > 0 ? moreList(changes, row, 6, 'rn-rows rn-two') : empty(t('noFriendChanges'), 'users'));
  // In one column with the button of All friends, which comes first.
  stack(place, 'after', await first('#friends-web-app h1.friends-title'), 'rn-friends-top', 2, root);
};
