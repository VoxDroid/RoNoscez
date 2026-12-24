import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { join } from '../../../src/core/join.ts';

const added: [string, EventListenerOrEventListenerObject][] = [];

beforeEach(async () => {
  // The document outlives a test, so the listener has to be taken off again.
  const listen = document.addEventListener.bind(document);
  const spy = vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
    added.push([type, listener]);
    listen(type, listener, options);
  });
  vi.resetModules();
  // @ts-expect-error bridge.ts has no imports or exports: it only does something.
  await import('../../../src/bridge.ts');
  spy.mockRestore();
});

afterEach(() => {
  for (const [type, listener] of added.splice(0)) document.removeEventListener(type, listener);
});

function launcher() {
  const calls = { joinMultiplayerGame: vi.fn(), joinGameInstance: vi.fn() };
  vi.stubGlobal('Roblox', { GameLauncher: calls });
  return calls;
}

/** Sends a request the way any script in the page could. Says whether it was taken. */
function ask(detail: unknown): boolean {
  return !document.dispatchEvent(new CustomEvent('ronoscez:join', { detail: JSON.stringify(detail), cancelable: true }));
}

describe('the bridge', () => {
  it('listens for join requests only', () => {
    expect(added.map(([type]) => type)).toEqual(['ronoscez:join']);
  });

  it('hands a join to the launcher of Roblox', () => {
    const calls = launcher();
    join(1818);
    expect(calls.joinMultiplayerGame).toHaveBeenCalledExactlyOnceWith(1818);
    expect(calls.joinGameInstance).not.toHaveBeenCalled();
    expect(location.href).toBe('https://www.roblox.com/home');
  });

  it('joins one server when it is named', () => {
    const calls = launcher();
    join(1818, 'abc-def');
    expect(calls.joinGameInstance).toHaveBeenCalledExactlyOnceWith(1818, 'abc-def');
    expect(calls.joinMultiplayerGame).not.toHaveBeenCalled();
  });

  it.each([42, null, {}, ['a']])('takes the server id %j as none', (serverId) => {
    const calls = launcher();
    expect(ask({ placeId: 5, serverId })).toBe(true);
    expect(calls.joinMultiplayerGame).toHaveBeenCalledExactlyOnceWith(5);
    expect(calls.joinGameInstance).not.toHaveBeenCalled();
  });

  it.each(['1818', 1.5, 2 ** 53, null, undefined, { valueOf: 1 }])('turns away the place id %j', (placeId) => {
    const calls = launcher();
    expect(ask({ placeId, serverId: 'a' })).toBe(false);
    expect(calls.joinGameInstance).not.toHaveBeenCalled();
    expect(calls.joinMultiplayerGame).not.toHaveBeenCalled();
  });

  it.each([undefined, {}, { GameLauncher: undefined }])('leaves the request to RoNoscez when Roblox is %j', (value) => {
    vi.stubGlobal('Roblox', value);
    expect(ask({ placeId: 5 })).toBe(false);
  });
});
