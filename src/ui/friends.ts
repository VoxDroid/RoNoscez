import type { Api } from '../api/index.ts';
import type { Person } from '../api/users.ts';
import { type Child, h } from '../core/dom.ts';
import { ApiError, together } from '../core/http.ts';
import { plural, t } from '../core/i18n.ts';
import { loadInto } from './layout.ts';

interface AskOptions<T> {
  into: HTMLElement;
  api: Api;
  me: number;
  signal: AbortSignal;
  /** What is known already, null for a friend who keeps it private. Trying again carries on where it stopped. */
  known: Map<number, T | null>;
  ask: (friend: number, signal: AbortSignal) => Promise<T>;
  /** Draws the friends with an answer that is not empty. */
  show: (found: Person[], friends: number) => Child;
}

/** Asks Roblox the same thing about each of your friends, with a bar that says how far it is. */
export function askFriends<T>({ into, api, me, signal, known, ask, show }: AskOptions<T>): void {
  let progress: HTMLProgressElement;
  void loadInto({
    into,
    signal,
    waiting: () => {
      progress = h('progress', { class: 'rn-progress', value: 0, 'aria-label': t('loading') });
      return progress;
    },
    load: () =>
      together(signal, async (here) => {
        const friends = await api.users.friends(me, here);
        progress.max = friends.length;
        await Promise.all(
          friends.map(async (friend) => {
            if (!known.has(friend)) {
              const answer = await ask(friend, here).catch((error) => {
                // What one friend keeps private must not stop the rest.
                if (!(error instanceof ApiError && (error.kind === 'forbidden' || error.kind === 'missing'))) throw error;
                return null;
              });
              known.set(friend, answer);
            }
            progress.value++;
          }),
        );
        const found = await api.users.people(
          friends.filter((friend) => known.get(friend)),
          here,
        );
        return { found, friends: friends.length, hidden: friends.filter((friend) => known.get(friend) === null).length };
      }),
    show: ({ found, friends, hidden }) => [
      show(found, friends),
      hidden > 0 && h('p', { class: 'rn-note' }, plural('friendsHidden', hidden)),
    ],
  });
}
