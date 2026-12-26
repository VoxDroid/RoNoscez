/**
 * The only code that runs inside the page itself. It passes a "join" request
 * to Roblox's launcher, says where friends are now to Roblox's own cards, and in
 * the avatar editor it keeps up to ten accessories on (editor.ts). A page could
 * already do all of it, so listening here gives it no new powers.
 */
import { openEditor } from './editor.ts';

// The address can start with a language.
if (/^(?:\/[a-z]{2}(?:-[a-z]{2,4})?)?\/my\/avatar\/?$/i.test(location.pathname)) openEditor();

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

// The same message that Roblox's live connection brings, when it brings one.
document.addEventListener('ronoscez:presence', (event) => {
  const people = read((event as CustomEvent<unknown>).detail);
  if (!Array.isArray(people) || !people.every((person) => Number.isSafeInteger(person?.userId))) return;
  document.dispatchEvent(new CustomEvent('Roblox.Presence.Update', { detail: people }));
});

/** Anyone can send these events, so they may hold anything. */
function read(detail: unknown): { placeId?: unknown; serverId?: unknown } {
  try {
    return JSON.parse(String(detail)) ?? {};
  } catch {
    return {};
  }
}
