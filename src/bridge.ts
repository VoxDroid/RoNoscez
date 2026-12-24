/**
 * The only code that runs inside the page itself. It passes a "join" request
 * to Roblox's launcher and can do nothing else: a page could already call the
 * same launcher, so listening here gives it no new powers.
 */
interface Launcher {
  joinMultiplayerGame(placeId: number): unknown;
  joinGameInstance(placeId: number, serverId: string): unknown;
}

document.addEventListener('ronoscez:join', (event) => {
  const launcher = (globalThis as { Roblox?: { GameLauncher?: Launcher } }).Roblox?.GameLauncher;
  if (!launcher) return;
  const { placeId, serverId } = read((event as CustomEvent<unknown>).detail);
  if (!Number.isSafeInteger(placeId) || (placeId as number) <= 0) return;
  const server = typeof serverId === 'string' ? serverId : null;
  if (server !== null && !/^[\da-f-]{36}$/i.test(server)) return;
  event.preventDefault();
  if (server !== null) launcher.joinGameInstance(placeId as number, server);
  else launcher.joinMultiplayerGame(placeId as number);
});

/** Anyone can send this event, so it may hold anything. */
function read(detail: unknown): { placeId?: unknown; serverId?: unknown } {
  try {
    return JSON.parse(String(detail)) ?? {};
  } catch {
    return {};
  }
}
