import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openSettings } from '../../../src/core/settings-page.ts';
import type { FakeChrome } from '../../support/chrome.ts';
import { FakeRoblox, status } from '../../support/roblox.ts';

const fake = () => chrome as unknown as FakeChrome;
let open: () => Promise<void>;

beforeEach(async () => {
  open = vi.fn(async () => undefined);
  fake().runtime.openOptionsPage = open;
  vi.resetModules();
  await import('../../../src/background.ts');
});

describe('the background script', () => {
  it('does nothing by being loaded', () => {
    expect(open).not.toHaveBeenCalled();
    expect(fake().runtime.onInstalled.size).toBe(1);
    expect(fake().runtime.onMessage.size).toBe(1);
  });

  it('opens the settings after installing', () => {
    fake().runtime.onInstalled.fire({ reason: 'install' });
    expect(open).toHaveBeenCalledOnce();
  });

  it.each(['update', 'chrome_update', 'shared_module_update'])('stays quiet after "%s"', (reason) => {
    fake().runtime.onInstalled.fire({ reason });
    expect(open).not.toHaveBeenCalled();
  });

  it('opens the settings when a page asks for them', async () => {
    fake().runtime.sendMessage = async (message) => fake().runtime.onMessage.fire(message);
    openSettings();
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  });

  it.each(['ronoscez:join', 'RONOSCEZ:SETTINGS', '', null, 42, { type: 'ronoscez:settings' }])(
    'ignores the message %j',
    (message) => {
      fake().runtime.onMessage.fire(message);
      expect(open).not.toHaveBeenCalled();
    },
  );
});

describe('looking for friends while Roblox is closed', () => {
  const ON = { lastOnline: { background: true } };
  const ONLINE = 'friends /v1/users/7/friends/online';
  const alarms = () => [...fake().alarms.set];
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  const save = (settings: unknown) => fake().storage.local.set({ settings });

  /** Turns it on, the way the settings page does. */
  async function start(answer: unknown = { data: [{ id: 1 }] }) {
    const roblox = new FakeRoblox({ [ONLINE]: answer });
    vi.stubGlobal('fetch', roblox.fetch);
    fake().permissions.granted = true;
    await save(ON);
    await vi.waitFor(() => expect(alarms()).toEqual([['online', 2]]));
    return roblox;
  }
  const ring = () => fake().alarms.onAlarm.fire({ name: 'online' });

  it('sets no timer and asks nothing unless it is turned on', async () => {
    const roblox = new FakeRoblox();
    vi.stubGlobal('fetch', roblox.fetch);
    fake().runtime.onStartup.fire();
    fake().runtime.onInstalled.fire({ reason: 'update' });
    await save({ theme: { on: true } });
    await fake().storage.local.set({ pins: [] });
    await settle();
    expect(alarms()).toEqual([]);
    expect(roblox.calls).toEqual([]);
  });

  it('writes down who is online for the last person who used Roblox', async () => {
    const roblox = await start();
    ring();
    await settle();
    expect(roblox.calls).toEqual([]);
    await fake().storage.local.set({ seen: { userId: 7, at: 1, people: {} } });
    ring();
    await vi.waitFor(() => expect(fake().storage.local.values['seen']).toMatchObject({ people: { '7:1': { game: null } } }));
    expect(roblox.to(ONLINE)).toHaveLength(1);
  });

  it('shrugs when Roblox does not answer, or the person is signed out', async () => {
    const roblox = await start(status(401));
    await fake().storage.local.set({ seen: { userId: 7, at: 1, people: {} } });
    ring();
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    await settle();
    expect(fake().storage.local.values['seen']).toEqual({ userId: 7, at: 1, people: {} });
  });

  it('waits before it tries a busy Roblox again', async () => {
    const answers = [status(429, { 'retry-after': '1' }), { data: [] }];
    const roblox = await start(() => answers.shift());
    await fake().storage.local.set({ seen: { userId: 7, at: 1, people: {} } });
    const began = performance.now();
    ring();
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(2), 3000);
    expect(performance.now() - began).toBeGreaterThan(900);
  });

  it('keeps the timer that is running when something else is changed', async () => {
    await start();
    const create = vi.spyOn(fake().alarms, 'create');
    await save({ ...ON, theme: { on: true } });
    await settle();
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['the option', {}],
    ['the whole feature', { lastOnline: { on: false, background: true } }],
  ])('stops and gives the permission back when %s is turned off', async (_, settings) => {
    await start();
    await save(settings);
    await vi.waitFor(() => expect(alarms()).toEqual([]));
    await vi.waitFor(() => expect(fake().permissions.granted).toBe(false));
  });

  it('turns the option off when the permission is taken away in the browser', async () => {
    await start();
    await fake().permissions.remove();
    await vi.waitFor(() => expect(fake().storage.local.values['settings']).toEqual({}));
    expect(alarms()).toEqual([]);
  });

  it('turns the option off when it comes from a backup and nobody was asked', async () => {
    await save(ON);
    await vi.waitFor(() => expect(fake().storage.local.values['settings']).toEqual({}));
    expect(alarms()).toEqual([]);
  });
});
