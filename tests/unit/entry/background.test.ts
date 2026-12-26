import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openSettings } from '../../../src/core/settings-page.ts';
import type { FakeChrome } from '../../support/chrome.ts';
import { FakeRoblox, status } from '../../support/roblox.ts';
import { textFiles } from '../../support/texts.ts';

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

  it('opens the settings after installing, with what there is to know first', () => {
    const create = vi.fn(async () => undefined);
    fake().tabs.create = create;
    fake().runtime.onInstalled.fire({ reason: 'install' });
    expect(create).toHaveBeenCalledExactlyOnceWith({ url: 'chrome-extension://made-up/options.html?welcome' });
  });

  it.each(['update', 'chrome_update', 'shared_module_update'])('stays quiet after "%s"', (reason) => {
    fake().runtime.onInstalled.fire({ reason });
    expect(open).not.toHaveBeenCalled();
  });

  it('keeps a no to all records for New updates too, on the update from 0.1.x', async () => {
    const no = {
      recentItems: { on: false },
      lastOnline: { on: false },
      serverBrowser: { remember: false },
      quickJoin: { remember: false },
    };
    const { local } = fake().storage;
    await local.set({ settings: no });
    const read = vi.spyOn(local, 'get');
    fake().runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.1.0' } as { reason: string });
    await vi.waitFor(() => expect(local.values['settings']).toEqual({ ...no, freshUpdates: { on: false } }));
    expect(read).toHaveBeenCalled();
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

describe('a page that needs the texts of another language', () => {
  const GERMAN = { language: 'de', by: 'Von $1' };
  /** Sends a message, and gives back what the script answers and whether it keeps the line open. */
  function send(message: unknown) {
    let open: unknown;
    const answer = new Promise((resolve) => {
      open = fake().runtime.onMessage.ask(message, resolve);
    });
    return { open, answer };
  }

  it('gets them', async () => {
    textFiles({ de: GERMAN });
    const { open, answer } = send({ texts: 'de' });
    expect(open).toBe(true);
    expect(await answer).toEqual(GERMAN);
  });

  it('gets new ones after an update', async () => {
    const { local } = fake().storage;
    await local.set({ texts: { language: 'de', version: '0.1.0', all: { by: 'Alt $1' } }, pins: [] });
    fake().runtime.onInstalled.fire({ reason: 'update' });
    await vi.waitFor(() => expect(Object.keys(local.values)).toEqual(['pins']));
  });

  it('hears so when there are none', async () => {
    textFiles({});
    expect(await send({ texts: 'de' }).answer).toBeUndefined();
  });

  it('gets no answer about anything else', () => {
    expect(send({ texts: 'nope' }).open).toBeUndefined();
    expect(send('ronoscez:settings').open).toBeUndefined();
  });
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

  it.each([
    ['is signed out, and then asks no more', 401, null],
    ['is somewhere that Roblox does not answer', 400, 7],
  ])('shrugs when the person %s', async (_, code, userId) => {
    const roblox = await start(status(code));
    await fake().storage.local.set({ seen: { userId: 7, at: 1, people: {} } });
    ring();
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    await settle();
    expect(fake().storage.local.values['seen']).toMatchObject({ userId, at: 1, people: {} });
  });

  it('asks nothing when a timer rings that should be gone', async () => {
    const roblox = await start();
    await fake().storage.local.set({ seen: { userId: 7, at: 1, people: {} }, settings: {} });
    ring();
    await settle();
    expect(roblox.calls).toEqual([]);
  });

  it('sets the timer again when the browser lost it, and takes nothing away', async () => {
    await start();
    fake().alarms.set.clear();
    vi.resetModules();
    await import('../../../src/background.ts');
    await vi.waitFor(() => expect(alarms()).toEqual([['online', 2]]));
    fake().alarms.set.clear();
    fake().storage.local.values = {};
    vi.resetModules();
    await import('../../../src/background.ts');
    await settle();
    expect(alarms()).toEqual([]);
    expect(fake().permissions.granted).toBe(true);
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
