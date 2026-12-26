import type { Api } from '../api/index.ts';
import type { Vault } from './vault.ts';

export interface Sighting {
  /** When this person was last seen online. */
  at: number;
  /** What they were playing then, if Roblox said so. */
  game: string | null;
  placeId: number | null;
}

export interface Seen {
  /** Who was signed in when Roblox was last asked. */
  userId: number | null;
  /** When Roblox last answered. */
  at: number;
  /** When somebody last set out to ask, also without an answer. */
  asked: number;
  /** By account and friend, because several people may use one browser. */
  people: Record<string, Sighting>;
}

export interface Present {
  id: number;
  game: string | null;
  placeId: number | null;
}

/** Roblox keeps no time for this any more, so RoNoscez looks who is there every two minutes. */
export const EVERY = 2 * 60_000;
/** Roblox allows 1,000 friends. This leaves room for a few accounts. */
const MOST = 3000;
const DAY = 24 * 60 * 60_000;

export function sighting(seen: Seen, userId: number, friendId: number): Sighting | undefined {
  return seen.people[`${userId}:${friendId}`];
}

/** Not more than fit. What is from the future goes first, because it would never make room, but only then: the clock may be wrong. */
export function latest(people: Record<string, Sighting>): Record<string, Sighting> {
  const list = Object.entries(people);
  const limit = Date.now() + DAY;
  const rank = ({ at }: Sighting) => (at < limit ? at : 0);
  if (list.length > MOST) list.sort(([, a], [, b]) => rank(b) - rank(a)).length = MOST;
  return Object.fromEntries(list);
}

export function note(seen: Seen, userId: number, present: readonly Present[], now: number): Seen {
  const fresh = Object.fromEntries(present.map(({ id, game, placeId }) => [`${userId}:${id}`, { at: now, game, placeId }]));
  return { ...seen, userId, at: now, people: latest({ ...seen.people, ...fresh }) };
}

/** Whether somebody was there when Roblox was last asked, and that was a moment ago. */
export function isOnline(seen: Seen, { at }: Sighting, now: number): boolean {
  return at === seen.at && now - at < 2 * EVERY;
}

/**
 * Looks who is online, unless another tab is doing that. Who goes first writes
 * that down before asking, so that many tabs, and errors, make no more questions.
 * `pause` is how long the last answer is good enough.
 */
export async function look(
  api: Pick<Api, 'users'>,
  vault: Vault,
  userId: number,
  signal?: AbortSignal,
  // A little less than the time between two looks, because timers are never exact.
  pause: number = EVERY - 10_000,
): Promise<void> {
  // In a private window the answer could not be kept.
  if (vault.seen.frozen) return;
  let mine = false;
  await vault.seen.update((seen) => {
    const now = Date.now();
    mine = seen.userId !== userId || Math.abs(now - seen.asked) >= pause;
    return mine ? { ...seen, userId, asked: now } : seen;
  });
  if (!mine) return;
  const present = await api.users.online(userId, signal);
  await vault.seen.update((seen) => note(seen, userId, present, Date.now()));
}
