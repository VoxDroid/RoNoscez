export const JOIN_EVENT = 'ronoscez:join';

/** A link that anyone can open to end up in the same server. */
export function serverLink(placeId: number, serverId: string): string {
  return `https://www.roblox.com/games/start?${new URLSearchParams({ placeId: String(placeId), gameInstanceId: serverId })}`;
}

/**
 * Starts Roblox. The small script in the page (bridge.ts) hands this to
 * Roblox's own launcher, so all of its usual windows appear. Without that
 * launcher, Roblox's public start page does the same.
 */
export function join(placeId: number, serverId: string | null = null): void {
  const detail = JSON.stringify({ placeId, serverId });
  const handled = !document.dispatchEvent(new CustomEvent(JOIN_EVENT, { detail, cancelable: true }));
  if (handled) return;
  location.assign(serverId ? serverLink(placeId, serverId) : `https://www.roblox.com/games/start?placeId=${placeId}`);
}
