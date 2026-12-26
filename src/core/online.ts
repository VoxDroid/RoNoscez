import type { Api } from '../api/index.ts';
import type { Presence } from '../api/users.ts';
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

/** Somebody who is in Roblox, as Roblox's own icons know it. */
export const presentOf = ({ userId, rootPlaceId: placeId, lastLocation }: Presence): Present => ({
  id: userId,
  placeId,
  // Without a place it says "Website" or "Studio", which is not a game.
  game: (placeId && lastLocation) || null,
});

/**
 * Adds who else is there to what the last look found. When that look is old, or
 * none has worked yet, they were seen now and not then.
 */
export function noteMore(seen: Seen, userId: number, present: readonly Present[]): Seen {
  if (seen.userId !== userId) return seen;
  const now = Date.now();
  // The time of the look stays, because not everybody was asked about.
  return { ...note(seen, userId, present, now - seen.at < 2 * EVERY ? seen.at : now), at: seen.at };
}

/** Whether somebody was there when Roblox was last asked, and that was a moment ago. */
export function isOnline(seen: Seen, { at }: Sighting, now: number): boolean {
  return at === seen.at && now - at < 2 * EVERY;
}

/** Who was there within this time and is not in the answer any more is looked at once more. */
const LATELY = 60 * 60_000;
/** As many as Roblox answers for at once. */
const AT_ONCE = 100;

/**
 * Roblox's list of friends who are online leaves some of them out now and then,
 * for minutes, while they play. What its icons go by knows better, so it is
 * asked about those who were just there.
 */
async function missed({ users }: Asking, seen: Seen, userId: number, found: readonly Present[], signal?: AbortSignal) {
  const there = new Set(found.map(({ id }) => id));
  const now = Date.now();
  const doubtful = Object.entries(seen.people)
    .filter(([key, { at }]) => key.startsWith(`${userId}:`) && now - at < LATELY)
    .map(([key]) => Number(key.slice(key.indexOf(':') + 1)))
    .filter((id) => !there.has(id))
    .slice(0, AT_ONCE);
  if (doubtful.length === 0 || !users.presences) return [];
  // Without an answer, the list alone has to do.
  const known = await users.presences(doubtful, signal).catch(() => []);
  return known.filter(({ userPresenceType }) => userPresenceType > 0).map(presentOf);
}

/** While Roblox is closed, the extension may only ask one of its services. */
type Asking = { users: Pick<Api['users'], 'online'> & Partial<Pick<Api['users'], 'presences'>> };

/**
 * Looks who is online, unless another tab is doing that. Who goes first writes
 * that down before asking, so that many tabs, and errors, make no more questions.
 * `pause` is how long the last answer is good enough.
 */
export async function look(
  api: Asking,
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
  const more = await missed(api, await vault.seen.get(), userId, present, signal);
  await vault.seen.update((seen) => note(seen, userId, [...present, ...more], Date.now()));
}
