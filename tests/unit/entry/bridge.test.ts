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
    join(1818, '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0');
    expect(calls.joinGameInstance).toHaveBeenCalledExactlyOnceWith(1818, '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0');
    expect(calls.joinMultiplayerGame).not.toHaveBeenCalled();
  });

  it.each([42, null, {}, ['a'], undefined])('takes the server id %j as none', (serverId) => {
    const calls = launcher();
    expect(ask({ placeId: 5, serverId })).toBe(true);
    expect(calls.joinMultiplayerGame).toHaveBeenCalledExactlyOnceWith(5);
    expect(calls.joinGameInstance).not.toHaveBeenCalled();
  });

  it.each(['1818', 1.5, 2 ** 53, 0, -5, null, undefined, { valueOf: 1 }])('turns away the place id %j', (placeId) => {
    const calls = launcher();
    expect(ask({ placeId })).toBe(false);
    expect(calls.joinGameInstance).not.toHaveBeenCalled();
    expect(calls.joinMultiplayerGame).not.toHaveBeenCalled();
  });

  it.each(['', 'abc', '../evil', 'x'.repeat(36)])('turns away the server id %j', (serverId) => {
    const calls = launcher();
    expect(ask({ placeId: 5, serverId })).toBe(false);
    expect(calls.joinGameInstance).not.toHaveBeenCalled();
    expect(calls.joinMultiplayerGame).not.toHaveBeenCalled();
  });

  it.each(['{', '', null, 5, 'null'])('ignores an event that holds %j', (detail) => {
    const calls = launcher();
    expect(document.dispatchEvent(new CustomEvent('ronoscez:join', { detail, cancelable: true }))).toBe(true);
    expect(calls.joinMultiplayerGame).not.toHaveBeenCalled();
  });

  it.each([undefined, {}, { GameLauncher: undefined }])('leaves the request to RoNoscez when Roblox is %j', (value) => {
    vi.stubGlobal('Roblox', value);
    expect(ask({ placeId: 5 })).toBe(false);
  });
});

describe('the editor of Roblox', () => {
  const define = Object.defineProperty;
  afterEach(() => {
    Object.defineProperty = define;
    history.replaceState(null, '', '/home');
  });

  it.each([
    ['/my/avatar', true],
    ['/My/Avatar/', true],
    ['/de/my/avatar', true],
    ['/pt-br/my/avatar', true],
    ['/users/my/avatar', false],
    ['/my/avatar/more', false],
    ['/home', false],
  ])('on %s is opened up: %s', async (address, opened) => {
    history.replaceState(null, '', address);
    vi.resetModules();
    await import('../../../src/bridge.ts');
    expect(Object.defineProperty !== define).toBe(opened);
  });
});
