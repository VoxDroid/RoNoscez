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
  /** When Roblox was last asked. */
  at: number;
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

export function sighting(seen: Seen, userId: number, friendId: number): Sighting | undefined {
  return seen.people[`${userId}:${friendId}`];
}

export function note(seen: Seen, userId: number, present: readonly Present[], now: number): Seen {
  const fresh = Object.fromEntries(present.map(({ id, game, placeId }) => [`${userId}:${id}`, { at: now, game, placeId }]));
  const people = Object.entries({ ...seen.people, ...fresh });
  if (people.length > MOST) people.sort(([, a], [, b]) => b.at - a.at).length = MOST;
  return { userId, at: now, people: Object.fromEntries(people) };
}

/** Whether somebody was there when Roblox was last asked, and that was a moment ago. */
export function isOnline(seen: Seen, { at }: Sighting, now: number): boolean {
  return at === seen.at && now - at < 2 * EVERY;
}

/** Looks who is online, unless another tab just did. */
export async function look(api: Pick<Api, 'users'>, vault: Vault, userId: number, signal?: AbortSignal): Promise<void> {
  const seen = await vault.seen.get();
  // A little less than the pause, because timers are never exact.
  if (seen.userId === userId && Math.abs(Date.now() - seen.at) < EVERY - 10_000) return;
  const present = await api.users.online(userId, signal);
  await vault.seen.update((saved) => note(saved, userId, present, Date.now()));
}
