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
  const { placeId, serverId } = JSON.parse((event as CustomEvent<string>).detail);
  if (!Number.isSafeInteger(placeId)) return;
  event.preventDefault();
  if (typeof serverId === 'string') launcher.joinGameInstance(placeId, serverId);
  else launcher.joinMultiplayerGame(placeId);
});
