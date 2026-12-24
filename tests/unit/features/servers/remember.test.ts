import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createVault, type Vault } from '../../../../src/core/vault.ts';
import { joinAndRemember } from '../../../../src/features/servers/remember.ts';
import type { FakeStorage } from '../../../support/chrome.ts';

const NOW = 1_800_000_000_000;
let vault: Vault;
let joined: unknown[];

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  vault = createVault((chrome.storage.local as unknown as FakeStorage).area);
  joined = [];
  const listener = (event: Event) => {
    event.preventDefault();
    joined.push(JSON.parse((event as CustomEvent<string>).detail));
  };
  document.addEventListener('ronoscez:join', listener);
  onTestFinished(() => document.removeEventListener('ronoscez:join', listener));
});

const server = (serverId: string) => ({ placeId: 20, serverId, name: 'Game' });

describe('joinAndRemember', () => {
  it('joins the server and notes when', async () => {
    const work = joinAndRemember(vault, server('a'), true);
    // The game starts at once, without waiting for storage.
    expect(joined).toEqual([{ placeId: 20, serverId: 'a' }]);
    await work;
    expect(await vault.servers.get()).toEqual([{ placeId: 20, serverId: 'a', name: 'Game', at: NOW }]);
  });

  it('only joins when nothing is to be remembered', async () => {
    await joinAndRemember(vault, server('a'), false);
    expect(joined).toHaveLength(1);
    expect(await vault.servers.get()).toEqual([]);
  });

  it('moves a server joined again to the front with the new time', async () => {
    await vault.servers.set([
      { ...server('a'), at: 1 },
      { ...server('b'), at: 2 },
    ]);
    await joinAndRemember(vault, { ...server('b'), name: 'New name' }, true);
    expect(await vault.servers.get()).toEqual([
      { placeId: 20, serverId: 'b', name: 'New name', at: NOW },
      { placeId: 20, serverId: 'a', name: 'Game', at: 1 },
    ]);
  });

  it('keeps the last twenty', async () => {
    for (let index = 1; index <= 22; index++) await joinAndRemember(vault, server(`s${index}`), true);
    const saved = await vault.servers.get();
    expect(saved).toHaveLength(20);
    expect([saved[0]?.serverId, saved.at(-1)?.serverId]).toEqual(['s22', 's3']);
  });
});
