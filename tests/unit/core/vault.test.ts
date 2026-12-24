import * as fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { num } from '../../../src/core/schema.ts';
import { Cell, createVault, exportVault, importVault, promote, type Vault } from '../../../src/core/vault.ts';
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
    friends: null,
  };
  for (const [name, cell] of Object.entries(vault)) {
    expect(cell.key).toBe(name);
    expect(await cell.get()).toEqual(empty[name as keyof typeof empty]);
  }
  expect(Object.keys(vault).sort()).toEqual(Object.keys(empty).sort());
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
    await vault.friends.set({ userId: 7, friends: [{ id: 1, name: 'a' }], changes: [] });
    const text = await exportVault(vault);
    const other = new FakeStorage();
    expect(await importVault(createVault(other.area), text)).toBe(true);
    expect(other.values).toEqual({ ...storage.values, hidden: [], servers: [], items: [], rows: { order: [], hidden: [] } });
  });

  it('leaves alone what the file does not mention, and ignores what it does not know', async () => {
    await vault.pins.set([pin(1)]);
    const file = { app: 'RoNoscez', version: 1, data: { notes: { 'profile:2': 'x' }, evil: 'y' } };
    expect(await importVault(vault, JSON.stringify(file))).toBe(true);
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
    expect(await importVault(vault, text)).toBe(false);
    expect(storage.values).toEqual(before);
  });

  it('survives any JSON', async () => {
    await fc.assert(
      fc.asyncProperty(fc.json(), async (json) => {
        const wrapped = `{"app":"RoNoscez","version":1,"data":{"settings":${json},"rows":${json}}}`;
        expect(await importVault(vault, json)).toBe(false);
        expect(typeof (await importVault(vault, wrapped))).toBe('boolean');
        expect(typeof (await vault.settings.get())).toBe('object');
        expect(Array.isArray((await vault.rows.get()).order)).toBe(true);
      }),
    );
  });
});
