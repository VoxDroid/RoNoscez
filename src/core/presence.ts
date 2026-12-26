import type { Presence } from '../api/users.ts';

export const PRESENCE_EVENT = 'ronoscez:presence';

/**
 * Tells Roblox's own page where people are now. The small script in the page
 * (bridge.ts) passes it on the way in which Roblox's live connection does, so
 * Roblox draws its own icons, names of experiences and menus anew.
 */
export function tellRoblox(people: readonly Presence[]): void {
  document.dispatchEvent(new CustomEvent(PRESENCE_EVENT, { detail: JSON.stringify(people) }));
}
