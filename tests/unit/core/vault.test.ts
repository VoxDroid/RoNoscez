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
    const request = vi.fn((name: string, _: LockOptions, work: () => Promise<unknown>) => {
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

  it('does not wait for ever for a lock that somebody else keeps', async () => {
    const patience = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(patience.signal);
    const request = (_: string, { signal }: LockOptions) =>
      new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));
    vi.stubGlobal('navigator', { locks: { request } });
    const saved = new Cell(storage.area, 'n', num, 0).update((now) => now + 1);
    await vi.waitFor(() => expect(timeout).toHaveBeenCalledExactlyOnceWith(1000));
    expect(storage.values).toEqual({});
    patience.abort();
    expect(await saved).toBe(1);
    vi.unstubAllGlobals();
    expect(storage.values).toEqual({ n: 1 });
  });

  it('does not try a second time without the lock when saving itself failed', async () => {
    const failed = vi.fn();
    vi.stubGlobal('navigator', { locks: { request: async (_: string, __: LockOptions, work: () => unknown) => work() } });
    const write = vi.spyOn(storage, 'set').mockRejectedValue(new Error('full'));
    await expect(new Cell(storage.area, 'n', num, 0, { failed }).update(() => 1)).rejects.toThrow('full');
    vi.unstubAllGlobals();
    expect(write).toHaveBeenCalledOnce();
    expect(failed).toHaveBeenCalledOnce();
  });

  it('says so too when an old tab may not even read any more', async () => {
    const failed = vi.fn();
    vi.spyOn(storage, 'get').mockRejectedValue(new Error('Extension context invalidated.'));
    await expect(new Cell(storage.area, 'n', num, 0, { failed }).update(() => 1)).rejects.toThrow('invalidated');
    expect(failed).toHaveBeenCalledOnce();
  });

  it('leaves nothing behind when the value is empty again', async () => {
    const cell = new Cell(storage.area, 'n', num, 0);
    await cell.set(1);
    await cell.set(0);
    expect(storage.values).toEqual({});
    expect(await cell.get()).toBe(0);
  });

  it('hands Firefox only what it lets a page call, and keeps the lock until it is done', async () => {
    const handed = new Set<unknown>();
    vi.stubGlobal('exportFunction', (work: (...given: unknown[]) => unknown) => {
      handed.add(work);
      return work;
    });
    const steps: string[] = [];
    const request = vi.fn(async (_: string, __: LockOptions, work: () => Promise<unknown>) => {
      // Anything else ends in "Permission denied".
      expect(handed.has(work)).toBe(true);
      steps.push('locked');
      await work();
      steps.push('free');
    });
    vi.stubGlobal('navigator', { locks: { request } });
    vi.spyOn(storage, 'set').mockImplementation(async () => void steps.push('saved'));
    await new Cell(storage.area, 'n', num, 0).update(() => 1);
    await vi.waitFor(() => expect(steps).toEqual(['locked', 'saved', 'free']));
    vi.unstubAllGlobals();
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
    rules: { words: [], makers: [] },
    servers: [],
    items: [],
    watched: [],
    visits: {},
    shelves: [],
    circles: {},
    rows: { order: [], hidden: [] },
    menu: { order: [], hidden: [] },
    tidy: {},
    folders: [],
    view: { folded: false, communities: 'name', shelf: '' },
    streamed: false,
    language: '',
    price: { at: 0, price: null },
    spoken: '',
    account: { userId: null, language: '', at: 0 },
    friends: [],
    seen: { userId: null, at: 0, asked: 0, people: {} },
    spent: { userId: null, at: 0, list: [] },
  };
  const { note, notes, ...cells } = vault;
  for (const [name, cell] of Object.entries(cells)) {
    expect(cell.key).toBe(name);
    expect(await cell.get()).toEqual(empty[name as keyof typeof empty]);
  }
  expect(Object.keys(cells).sort()).toEqual(Object.keys(empty).sort());
  expect(note('profile:5').key).toBe('note:profile:5');
  expect(await note('profile:5').get()).toBe('');
  expect(await notes()).toEqual({});
});

describe('notes', () => {
  it('are saved one by one, so that saving one never touches another', async () => {
    await vault.note('profile:1').set('one');
    const write = vi.spyOn(storage, 'set');
    await vault.note('community:2').set('two');
    expect(write).toHaveBeenCalledExactlyOnceWith({ 'note:community:2': 'two' });
    expect(await vault.notes()).toEqual({ 'profile:1': 'one', 'community:2': 'two' });
    await vault.note('profile:1').set('');
    expect(storage.values).toEqual({ 'note:community:2': 'two' });
  });

  it('are read the way a text box shows them, also when a backup was edited by hand', async () => {
    storage.values = {
      'note:profile:1': '  one\r\ntwo\r\n',
      'note:profile:2': ' \r\n ',
      'note:profile:3': `${'x'.repeat(1999)} y`,
    };
    expect(await vault.note('profile:1').get()).toBe('one\ntwo');
    expect(await vault.notes()).toEqual({ 'profile:1': 'one\ntwo', 'profile:3': 'x'.repeat(1999) });
  });

  it('leave out what cannot be a note', async () => {
    storage.values = {
      'note:profile:1': 'fine',
      'note:profile:2': 5,
      'note:profile:3': '',
      'note:profile:x': 'no number',
      'note:other:4': 'no such page',
      'note:my-profile:5': 'something in front',
      'note:profile:6 or 7': 'something behind',
      'note:': 'nothing',
      pins: [],
    };
    expect(await vault.notes()).toEqual({ 'profile:1': 'fine' });
  });
});

it('writes history by default, and says so when anything cannot be saved', async () => {
  await vault.items.update(() => [{ id: 1, type: 'Asset', name: 'Hat', at: 1 }]);
  expect(await vault.items.get()).toHaveLength(1);
  const failed = vi.fn();
  const watched = createVault(storage.area, { failed });
  vi.spyOn(storage, 'set').mockRejectedValue(new Error('full'));
  await expect(watched.pins.set([pin(1)])).rejects.toThrow('full');
  await expect(watched.items.set([])).rejects.toThrow('full');
  await expect(watched.note('profile:1').set('a')).rejects.toThrow('full');
  expect(failed).toHaveBeenCalledTimes(3);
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
    await vault.note('profile:1').set(long);
    expect((await vault.notes())['profile:1']).toHaveLength(2000);
  });

  it('keeps of each feature only as many options, and as long, as any can need', async () => {
    const options = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`o${index}`, index === 0 ? true : long]));
    for (const save of [() => vault.settings.set({ theme: options }), () => storage.set({ settings: { theme: options } })]) {
      await storage.clear();
      await save();
      const kept = Object.entries((await vault.settings.get())['theme'] ?? {});
      expect(kept).toHaveLength(20);
      expect(kept.map(([, value]) => (typeof value === 'string' ? value.length : value))).toEqual([
        true,
        ...Array.from({ length: 19 }, () => 40),
      ]);
    }
  });

  it('keeps few servers, items, rows, accounts and changes', async () => {
    const many = <T>(count: number, make: (id: number) => T) => Array.from({ length: count }, (_, index) => make(index + 1));
    await vault.servers.set(many(50, (id) => ({ placeId: id, serverId: 'a', name: 'a', at: 1 })));
    await vault.items.set(many(50, (id) => ({ id, type: 'Asset' as const, name: 'a', at: 1 })));
    await vault.hidden.set(many(600, pin));
    await vault.rows.set({ order: many(300, String), hidden: many(300, String) });
    const changes = many(300, (id) => ({ id, name: 'a', gone: true, at: 1 }));
    const friends = many(6000, (id) => ({ id, name: 'a' }));
    await vault.friends.set(many(12, (userId) => ({ userId, at: 1, named: true, friends, changes })));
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

it.each([
  ['EU', 1000, 9],
  ['eur', 1000, 9],
  ['EUR', 0, 9],
  ['EUR', 1000, -1],
])('forgets a price of Robux that makes no sense, so that Roblox is asked again: %s, %s for %s', async (code, robux, amount) => {
  storage.values = { price: { at: 5, price: { code, robux, amount } } };
  expect(await vault.price.get()).toEqual({ at: 0, price: null });
  storage.values = { price: { at: 5, price: { code: 'EUR', robux: 1000, amount: 9.99 } } };
  expect(await vault.price.get()).toEqual({ at: 5, price: { code: 'EUR', robux: 1000, amount: 9.99 } });
});

describe('followed prices, visits, favorites and labels', () => {
  const watched = (id: number) => ({ id, type: 'Asset' as const, name: 'Hat', price: 5, at: 1, full: true });

  it('keeps five hundred prices, a favorite for every friend that one can have, and fifty labels or folders', async () => {
    const many = <T>(count: number, make: (id: number) => T) => Array.from({ length: count }, (_, index) => make(index + 1));
    const folders = many(60, (id) => ({ name: String(id), ids: [], closed: false }));
    await vault.watched.set(many(600, watched));
    await vault.circles.set({ '7': { favorites: many(1200, (id) => id), labels: folders } });
    await vault.shelves.set(folders);
    const mine = (await vault.circles.get())['7'];
    const sizes = [await vault.watched.get(), mine?.favorites, mine?.labels, await vault.shelves.get()];
    expect(sizes.map((list) => list?.length)).toEqual([500, 1000, 50, 50]);
  });

  it('keeps the favorites and labels of twenty accounts, however they got there', async () => {
    const all = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [String(index + 1), { favorites: [1], labels: [] }]));
    await vault.circles.set(all);
    expect(Object.keys(await vault.circles.get())).toHaveLength(20);
    storage.values = { circles: all };
    expect(Object.keys(await vault.circles.get())).toHaveLength(20);
  });

  it('keeps the latest five hundred visits, whichever order they were written in', async () => {
    const all = Object.fromEntries(Array.from({ length: 600 }, (_, index) => [String(index + 1), (index * 7) % 600]));
    await vault.visits.set(all);
    const kept = Object.values(await vault.visits.get());
    expect(kept).toHaveLength(500);
    expect(Math.min(...kept)).toBe(100);
    storage.values = { visits: all };
    expect(Object.keys(await vault.visits.get())).toHaveLength(500);
  });

  it('drops a price or a favorite that makes no sense, and keeps the rest', async () => {
    storage.values = {
      watched: [watched(1), { ...watched(2), type: 'Place' }, { ...watched(3), price: 'dear' }, { ...watched(4), price: null }],
      circles: { '7': { favorites: [3, -1, 'x', 4], labels: [{ name: 'School', ids: [-2, 9] }, 'x'] } },
      visits: [1],
    };
    expect((await vault.watched.get()).map((entry) => [entry.id, entry.price])).toEqual([
      [1, 5],
      [4, null],
    ]);
    expect(await vault.circles.get()).toEqual({
      '7': { favorites: [3, 4], labels: [{ name: 'School', ids: [9], closed: false }] },
    });
    expect(await vault.visits.get()).toEqual({});
  });

  it('remembers no visit in a private window, but what somebody chose there', async () => {
    const secret = createVault(storage.area, { incognito: true });
    await secret.visits.update(() => ({ '200': 1 }));
    expect(storage.values).toEqual({});
    await secret.watched.update(() => [watched(1)]);
    await secret.circles.update(() => ({ '7': { favorites: [9], labels: [{ name: 'School', ids: [9], closed: false }] } }));
    expect(Object.keys(storage.values)).toEqual(['watched', 'circles']);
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
    await secret.friends.update(() => [{ userId: 1, at: 1, named: true, friends: [], changes: [] }]);
    await secret.seen.update((now) => ({ ...now, at: 1 }));
    await secret.spent.set({ userId: 1, at: 1, list: [] });
    expect(storage.values).toEqual(before);
    await secret.pins.update(() => [pin(1)]);
    expect(await vault.pins.get()).toEqual([pin(1)]);
    // Clearing the list is asking for something too.
    await secret.items.clear();
    expect(await vault.items.get()).toEqual([]);
  });
});

it('erases also what another tab was saving at that moment', async () => {
  vi.useFakeTimers();
  await vault.pins.set([pin(1)]);
  const done = eraseVault(storage.area);
  await vi.advanceTimersByTimeAsync(10);
  expect(storage.values).toEqual({});
  await storage.set({ 'note:profile:1': 'back again' });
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
    await vault.note('profile:1').set('Good trader');
    await vault.settings.set({ theme: { on: true, accent: '#ff0000' } });
    await vault.friends.set([{ userId: 7, at: 5, named: true, friends: [{ id: 1, name: 'a' }], changes: [] }]);
    await vault.watched.set([{ id: 1, type: 'Asset', name: 'Hat', price: null, at: 5, full: true }]);
    await vault.visits.set({ '200': 5 });
    await vault.shelves.set([{ name: 'Obbies', ids: [200], closed: true }]);
    await vault.circles.set({
      '7': { favorites: [9, 4], labels: [{ name: 'School', ids: [9], closed: false }] },
      '8': { favorites: [5], labels: [] },
    });
    await vault.view.set({ folded: true, communities: 'rank', shelf: 'Obbies' });
    const text = await exportVault(vault);
    const other = new FakeStorage();
    expect(await importVault(createVault(other.area), other.area, text)).toBe(true);
    const seen = { userId: null, at: 0, asked: 0, people: {} };
    expect(other.values).toEqual({
      ...storage.values,
      hidden: [],
      rules: { words: [], makers: [] },
      streamed: false,
      price: { at: 0, price: null },
      servers: [],
      items: [],
      rows: { order: [], hidden: [] },
      menu: { order: [], hidden: [] },
      tidy: {},
      folders: [],
      language: '',
      spoken: '',
      account: { userId: null, language: '', at: 0 },
      seen,
      spent: { userId: null, at: 0, list: [] },
    });
  });

  it('leaves alone what the file does not mention, and ignores what it does not know', async () => {
    await vault.pins.set([pin(1)]);
    await vault.note('profile:1').set('mine');
    const load = (data: object) => importVault(vault, storage.area, JSON.stringify({ app: 'RoNoscez', version: 1, data }));
    expect(await load({ evil: 'y', hidden: [] })).toBe(true);
    expect(storage.values).toEqual({ pins: [pin(1)], hidden: [], 'note:profile:1': 'mine' });
  });

  it('replaces the notes when the file has some', async () => {
    await vault.note('profile:1').set('old');
    await vault.note('profile:2').set('old');
    const data = { notes: { 'profile:2': 'new', 'profile:3': 'new' } };
    const file = JSON.stringify({ app: 'RoNoscez', version: 1, data });
    expect(await importVault(vault, storage.area, file)).toBe(true);
    expect(storage.values).toEqual({ 'note:profile:2': 'new', 'note:profile:3': 'new' });
  });

  it('can always load what it saved, however much that is', async () => {
    // As many of the longest notes as a browser lets an extension save.
    const text = 'x'.repeat(2000);
    storage.values = Object.fromEntries(Array.from({ length: 5200 }, (_, index) => [`note:profile:${index + 1}`, text]));
    const file = await exportVault(vault);
    expect(file.length).toBeGreaterThan(10_485_760);
    expect(await importVault(vault, storage.area, file)).toBe(true);
  });

  it.each([
    ['text', 'hello'],
    ['nothing', ''],
    ['another app', '{"app":"Other","version":1,"data":{}}'],
    ['a later version', '{"app":"RoNoscez","version":2,"data":{}}'],
    ['an entry that cannot be one', '{"app":"RoNoscez","version":1,"data":{"pins":[{"universeId":"no"}]}}'],
    ['a folder with something odd in it', '{"app":"RoNoscez","version":1,"data":{"folders":[{"name":"a","ids":[1,"b"]}]}}'],
    ['a note about nothing', '{"app":"RoNoscez","version":1,"data":{"notes":{"nonsense":"x"}}}'],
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
    await expect(importVault(vault, storage.area, file)).rejects.toThrow('quota exceeded');
  });

  it('does not even read a file that cannot be a backup', async () => {
    const read = vi.spyOn(JSON, 'parse');
    expect(await importVault(vault, storage.area, ' '.repeat(20_000_001))).toBe(false);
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

it('keeps the hidden parts of pages by the kind of page, and no more than it can use', async () => {
  storage.values = { tidy: { experience: ['About', 5, 'a'.repeat(300)], home: Array(150).fill('x') } };
  const tidy = await vault.tidy.get();
  expect(tidy['experience']).toEqual(['About', 'a'.repeat(200)]);
  expect(tidy['home']).toHaveLength(100);
  storage.values = { tidy: 'rubbish' };
  expect(await vault.tidy.get()).toEqual({});
});

it('keeps settings by names that can be names, and not more of them than there could be', async () => {
  const many = Object.fromEntries(Array.from({ length: 300 }, (_, index) => [`f${index}`, { on: true }]));
  storage.values = { settings: { ['x'.repeat(201)]: { on: true }, ...many } };
  const settings = await vault.settings.get();
  expect(Object.keys(settings)).toHaveLength(200);
  expect(settings['f0']).toEqual({ on: true });
  expect(Object.keys(settings).every((name) => name.length <= 200)).toBe(true);
});

it('turns every kind of line break in a note into the one of a text box', async () => {
  storage.values = { 'note:profile:1': 'one\rtwo\r\nthree' };
  expect(await vault.note('profile:1').get()).toBe('one\ntwo\nthree');
});

it('shows the pages unfolded and by name when what was saved about that is odd', async () => {
  storage.values = { view: {} };
  expect(await vault.view.get()).toEqual({ folded: false, communities: 'name', shelf: '' });
});

it('still reads a backup of exactly the largest size', async () => {
  const file = JSON.stringify({ app: 'RoNoscez', version: 1, data: {} }).padEnd(20_000_000, ' ');
  expect(await importVault(vault, storage.area, file)).toBe(true);
});

it('keeps the name from before of a friend who has another one', async () => {
  const change = { id: 8, name: 'new', gone: false, at: 9 };
  const saved = [{ userId: 5, at: 6, named: true, friends: [], changes: [{ ...change, was: 'old' }, change] }];
  await vault.friends.set(saved);
  expect(await vault.friends.get()).toEqual(saved);
});

it('reads back every part of what it saved about servers, items, friends and folders', async () => {
  const saved = {
    servers: [{ placeId: 1, serverId: 'a', name: 'Tower', at: 2 }],
    items: [{ id: 3, type: 'Bundle' as const, name: 'Knight', at: 4 }],
    friends: [
      { userId: 5, at: 6, named: false, friends: [{ id: 7, name: 'b' }], changes: [{ id: 8, name: 'c', gone: false, at: 9 }] },
    ],
    folders: [{ name: 'Mine', ids: [10], closed: false }],
  };
  storage.values = structuredClone(saved);
  expect(await vault.servers.get()).toEqual(saved.servers);
  expect(await vault.items.get()).toEqual(saved.items);
  expect(await vault.friends.get()).toEqual(saved.friends);
  expect(await vault.folders.get()).toEqual(saved.folders);
  // A folder that does not say is open.
  storage.values = { folders: [{ name: 'Mine', ids: [] }] };
  expect((await vault.folders.get())[0]?.closed).toBe(false);
});

describe('a name from a card that said more than the name', () => {
  it('is cut at the end of its first line when pins and hidden experiences are read', async () => {
    await chrome.storage.local.set({
      pins: [{ universeId: 1, placeId: 1, name: 'Tower\nSomebody, Another' }],
      hidden: [{ universeId: 2, placeId: 2, name: 'Kite\nSomebody' }],
    });
    const vault = createVault((chrome.storage.local as unknown as FakeStorage).area);
    expect((await vault.pins.get()).map((pin) => pin.name)).toEqual(['Tower']);
    expect((await vault.hidden.get()).map((entry) => entry.name)).toEqual(['Kite']);
  });
});
