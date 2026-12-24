import { join } from '../../core/join.ts';
import { promote, type Vault } from '../../core/vault.ts';

const KEPT = 20;

/** Joins a server and notes it down, so that there is a way back to it. */
export async function joinAndRemember(
  vault: Vault,
  server: { placeId: number; serverId: string; name: string },
  remember: boolean,
): Promise<void> {
  join(server.placeId, server.serverId);
  if (!remember) return;
  const same = (other: { serverId: string }) => other.serverId === server.serverId;
  await vault.servers.update((saved) => promote(saved, { ...server, at: Date.now() }, same, KEPT));
}
