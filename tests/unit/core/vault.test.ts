import * as fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { num } from '../../../src/core/schema.ts';
import { Cell, createVault, eraseVault, exportVault, importVault, promote, type Vault } from '../../../src/core/vault.ts';
import { FakeStorage } from '../../support/chrome.ts';

let storage: FakeStorage;
let vault: Vault;
beforeEach(() => {
  storage = new FakeStorage();
  vault = createVault(storage.area);
});

const pin = (universeId: number) => ({ universeId, placeId: universeId * 10, name: `Game ${universeId}` });

describe('Cell', () => {
  it('starts empty, saves and reads back', async () => {
    const cell = new Cell(storage.area, 'n', num, 0);
    expect(await cell.get()).toBe(0);
    await cell.set(4);
    expect(await cell.get()).toBe(4);
  });

  it('uses the empty value for rubbish', async () => {
    storage.values = { n: 'rubbish' };
    expect(await new Cell(storage.area, 'n', num, 0).get()).toBe(0);
  });

  it('counts every one of many changes at once', async () => {
    const cell = new Cell(storage.area, 'n', num, 0);
    await Promise.all(Array.from({ length: 50 }, () => cell.update((value) => value + 1)));
    expect(await cell.get()).toBe(50);
  });

  it('waits for other tabs, which share the storage but not this queue', async () => {
    const waiting = new Map<string, Promise<unknown>>();
    const request = vi.fn((name: string, work: () => Promise<unknown>) => {
      const next = (waiting.get(name) ?? Promise.resolve()).then(work);
      waiting.set(name, next);
      return next;
    });
    vi.stubGlobal('navigator', { locks: { request } });
    const tabs = [1, 2, 3].map(() => new Cell(storage.area, 'n', num, 0));
    await Promise.all(tabs.flatMap((tab) => [tab.update((value) => value + 1), tab.update((value) => value + 1)]));
    vi.unstubAllGlobals();
    expect(storage.values['n']).toBe(6);
    expect(request.mock.calls.every(([name]) => name === 'ronoscez:n')).toBe(true);
  });

  it('works where the browser has no locks', async () => {
    vi.stubGlobal('navigator', {});
    const value = await new Cell(storage.area, 'n', num, 0).update((now) => now + 1);
    vi.unstubAllGlobals();
    expect(value).toBe(1);
  });

  it('says so when something could not be saved, and does not pretend that it was', async () => {
    const failed = vi.fn();
    const cell = new Cell(storage.area, 'n', num, 0, { failed });
    vi.spyOn(storage, 'set').mockRejectedValueOnce(new Error('quota exceeded'));
    await expect(cell.update(() => 1)).rejects.toThrow('quota');
    expect(failed).toHaveBeenCalledOnce();
    await cell.update(() => 2);
    expect(await cell.get()).toBe(2);
    expect(failed).toHaveBeenCalledOnce();
  });

  it('refuses to write what it could not read back', async () => {
    const cell = new Cell(storage.area, 'n', num, 0);
    await expect(cell.set('x' as unknown as number)).rejects.toThrow('a number');
    expect(storage.values).toEqual({});
  });

  it('goes on after a change that failed', async () => {
    const cell = new Cell(storage.area, 'n', num, 0);
    const bad = cell.update(() => {
      throw new Error('no');
    });
    const good = cell.update((value) => value + 1);
    await expect(bad).rejects.toThrow('no');
    expect(await good).toBe(1);
  });

  it('reports changes of its own key until the signal ends', async () => {
    const cell = new Cell(storage.area, 'n', num, 0);
    const seen = vi.fn();
    const controller = new AbortController();
    cell.onChange(seen, controller.signal);
    await cell.set(1);
    await storage.set({ other: 1 });
    await storage.set({ n: 'rubbish' });
    await storage.clear();
    expect(seen.mock.calls).toEqual([[1], [0], [0]]);
    controller.abort();
    await cell.set(9);
    expect(seen).toHaveBeenCalledTimes(3);
    expect(storage.onChanged.size).toBe(0);
  });
});

it('does not listen for a feature that has already ended', () => {
  vault.pins.onChange(() => undefined, AbortSignal.abort());
  expect(storage.onChanged.size).toBe(0);
});

it('keeps every kind of data under its own name, empty at first', async () => {
  const empty = {
    settings: {},
    pins: [],
    hidden: [],
    notes: {},
    servers: [],
    items: [],
    rows: { order: [], hidden: [] },
    friends: [],
  };
  for (const [name, cell] of Object.entries(vault)) {
    expect(cell.key).toBe(name);
    expect(await cell.get()).toEqual(empty[name as keyof typeof empty]);
  }
  expect(Object.keys(vault).sort()).toEqual(Object.keys(empty).sort());
});

describe('limits', () => {
  const long = 'x'.repeat(5000);

  it('cuts off lists and texts that are too long, however they got there', async () => {
    const list = Array.from({ length: 600 }, (_, index) => ({ ...pin(index + 1), name: long }));
    for (const save of [() => vault.pins.set(list), () => storage.set({ pins: list })]) {
      await storage.clear();
      await save();
      const pins = await vault.pins.get();
      expect(pins).toHaveLength(500);
      expect([pins[0]?.universeId, pins[0]?.name.length]).toEqual([1, 200]);
    }
    await vault.notes.set({ 'profile:1': long });
    expect((await vault.notes.get())['profile:1']).toHaveLength(2000);
  });

  it('keeps few servers, items, rows, accounts and changes', async () => {
    const many = <T>(count: number, make: (id: number) => T) => Array.from({ length: count }, (_, index) => make(index + 1));
    await vault.servers.set(many(50, (id) => ({ placeId: id, serverId: 'a', name: 'a', at: 1 })));
    await vault.items.set(many(50, (id) => ({ id, type: 'Asset' as const, name: 'a', at: 1 })));
    await vault.hidden.set(many(600, pin));
    await vault.rows.set({ order: many(300, String), hidden: many(300, String) });
    const changes = many(300, (id) => ({ id, name: 'a', gone: true, at: 1 }));
    const friends = many(6000, (id) => ({ id, name: 'a' }));
    await vault.friends.set(many(12, (userId) => ({ userId, at: 1, friends, changes })));
    const rows = await vault.rows.get();
    const accounts = await vault.friends.get();
    const sizes = [
      await vault.servers.get(),
      await vault.items.get(),
      await vault.hidden.get(),
      rows.order,
      rows.hidden,
      accounts,
    ];
    expect(sizes.map((list) => list.length)).toEqual([20, 24, 500, 200, 200, 10]);
    expect([accounts[0]?.friends.length, accounts[0]?.changes.length]).toEqual([5000, 200]);
  });
});

describe('a private window', () => {
  it('writes nothing down about where someone has been, but keeps what they ask for', async () => {
    const seen = { id: 1, type: 'Asset' as const, name: 'Hat', at: 1 };
    await vault.items.set([seen]);
    const secret = createVault(storage.area, { incognito: true });
    const before = structuredClone(storage.values);
    expect(await secret.items.update((items) => [{ ...seen, id: 2 }, ...items])).toHaveLength(2);
    await secret.servers.update(() => [{ placeId: 1, serverId: 'a', name: 'a', at: 1 }]);
    await secret.friends.update(() => [{ userId: 1, at: 1, friends: [], changes: [] }]);
    expect(storage.values).toEqual(before);
    await secret.pins.update(() => [pin(1)]);
    expect(await vault.pins.get()).toEqual([pin(1)]);
    // Clearing the list is asking for something too.
    await secret.items.set([]);
    expect(await vault.items.get()).toEqual([]);
  });
});

it('erases also what another tab was saving at that moment', async () => {
  vi.useFakeTimers();
  await vault.pins.set([pin(1)]);
  const done = eraseVault(storage.area);
  await vi.advanceTimersByTimeAsync(10);
  expect(storage.values).toEqual({});
  await storage.set({ notes: { 'profile:1': 'back again' } });
  await vi.advanceTimersByTimeAsync(500);
  await done;
  expect(storage.values).toEqual({});
});

describe('promote', () => {
  it('puts the entry first, once, and keeps the list short', () => {
    expect(promote([1, 2, 3], 2, (other) => other === 2, 5)).toEqual([2, 1, 3]);
    expect(promote([1, 2, 3], 4, (other) => other === 4, 3)).toEqual([4, 1, 2]);
  });
});

describe('backup', () => {
  it('brings everything back on another computer', async () => {
    await vault.pins.set([pin(1), pin(2)]);
    await vault.notes.set({ 'profile:1': 'Good trader' });
    await vault.settings.set({ theme: { on: true, accent: '#ff0000' } });
    await vault.friends.set([{ userId: 7, at: 5, friends: [{ id: 1, name: 'a' }], changes: [] }]);
    const text = await exportVault(vault);
    const other = new FakeStorage();
    expect(await importVault(createVault(other.area), other.area, text)).toBe(true);
    expect(other.values).toEqual({ ...storage.values, hidden: [], servers: [], items: [], rows: { order: [], hidden: [] } });
  });

  it('leaves alone what the file does not mention, and ignores what it does not know', async () => {
    await vault.pins.set([pin(1)]);
    const file = { app: 'RoNoscez', version: 1, data: { notes: { 'profile:2': 'x' }, evil: 'y' } };
    expect(await importVault(vault, storage.area, JSON.stringify(file))).toBe(true);
    expect(await vault.pins.get()).toEqual([pin(1)]);
    expect(storage.values).not.toHaveProperty('evil');
  });

  it.each([
    ['text', 'hello'],
    ['nothing', ''],
    ['another app', '{"app":"Other","version":1,"data":{}}'],
    ['a later version', '{"app":"RoNoscez","version":2,"data":{}}'],
    ['one bad part', '{"app":"RoNoscez","version":1,"data":{"pins":[],"notes":{"a":5}}}'],
  ])('changes nothing for %s', async (_, text) => {
    await vault.pins.set([pin(1)]);
    const before = structuredClone(storage.values);
    expect(await importVault(vault, storage.area, text)).toBe(false);
    expect(storage.values).toEqual(before);
  });

  it('writes everything in one go, or nothing when the storage is full', async () => {
    await vault.pins.set([pin(1)]);
    const write = vi.spyOn(storage, 'set');
    const file = JSON.stringify({ app: 'RoNoscez', version: 1, data: { pins: [], hidden: [], notes: {} } });
    expect(await importVault(vault, storage.area, file)).toBe(true);
    expect(write).toHaveBeenCalledOnce();
    write.mockRejectedValueOnce(new Error('quota exceeded'));
    expect(await importVault(vault, storage.area, file)).toBe(false);
  });

  it('does not even read a file that cannot be a backup', async () => {
    const read = vi.spyOn(JSON, 'parse');
    expect(await importVault(vault, storage.area, ' '.repeat(8_000_001))).toBe(false);
    expect(read).not.toHaveBeenCalled();
  });

  it('survives any JSON', async () => {
    await fc.assert(
      fc.asyncProperty(fc.json(), async (json) => {
        const wrapped = `{"app":"RoNoscez","version":1,"data":{"settings":${json},"rows":${json}}}`;
        expect(await importVault(vault, storage.area, json)).toBe(false);
        expect(typeof (await importVault(vault, storage.area, wrapped))).toBe('boolean');
        expect(typeof (await vault.settings.get())).toBe('object');
        expect(Array.isArray((await vault.rows.get()).order)).toBe(true);
      }),
    );
  });
});
