import { arr, bool, id, maybe, num, obj, oneOf, type Parser, record, some, str } from './schema.ts';

/** One saved value, checked every time it is read. */
export class Cell<T> {
  readonly key: string;
  readonly parse: Parser<T>;
  #empty: T;
  #area: chrome.storage.StorageArea;
  #tail: Promise<unknown> = Promise.resolve();

  constructor(area: chrome.storage.StorageArea, key: string, parse: Parser<T>, empty: T) {
    this.#area = area;
    this.key = key;
    this.parse = parse;
    this.#empty = empty;
  }

  async get(): Promise<T> {
    const stored = await this.#area.get(this.key);
    return this.#read(stored[this.key]);
  }

  async set(value: T): Promise<void> {
    await this.#area.set({ [this.key]: value });
  }

  /** Changes run one after the other, so that two quick ones both count. */
  update(change: (value: T) => T): Promise<T> {
    const next = this.#tail.then(async () => {
      const value = change(await this.get());
      await this.set(value);
      return value;
    });
    this.#tail = next.catch(() => undefined);
    return next;
  }

  onChange(callback: (value: T) => void, signal: AbortSignal): void {
    if (signal.aborted) return;
    const listener = (changes: Record<string, chrome.storage.StorageChange>) => {
      const change = changes[this.key];
      if (change) callback(this.#read(change.newValue));
    };
    this.#area.onChanged.addListener(listener);
    signal.addEventListener('abort', () => this.#area.onChanged.removeListener(listener), { once: true });
  }

  #read(value: unknown): T {
    if (value === undefined) return this.#empty;
    try {
      return this.parse(value);
    } catch {
      return this.#empty;
    }
  }
}

const experience = obj({ universeId: id, placeId: id, name: str });
const joined = obj({ placeId: id, serverId: str, name: str, at: num });
const item = obj({ id, type: oneOf('Asset', 'Bundle'), name: str, at: num });
const friend = obj({ id, name: str });
const change = obj({ id, name: str, gone: bool, at: num });
const watch = obj({ userId: id, friends: arr(friend), changes: some(change) });

const optionValue: Parser<string | boolean> = (value, path) => (typeof value === 'boolean' ? value : str(value, path));

/** Everything that RoNoscez keeps. All of it stays in this browser. */
export function createVault(area: chrome.storage.StorageArea) {
  return {
    settings: new Cell(area, 'settings', record(record(optionValue)), {}),
    pins: new Cell(area, 'pins', some(experience), []),
    hidden: new Cell(area, 'hidden', some(experience), []),
    notes: new Cell(area, 'notes', record(str), {}),
    servers: new Cell(area, 'servers', some(joined), []),
    items: new Cell(area, 'items', some(item), []),
    rows: new Cell(area, 'rows', obj({ order: some(str), hidden: some(str) }), { order: [], hidden: [] }),
    friends: new Cell(area, 'friends', maybe(watch), null),
  };
}

export type Vault = ReturnType<typeof createVault>;

/** Puts an entry first, drops an older copy of it and keeps the list short. */
export function promote<T>(list: readonly T[], entry: T, same: (other: T) => boolean, limit: number): T[] {
  return [entry, ...list.filter((other) => !same(other))].slice(0, limit);
}

/** A backup file: every cell by name, plus a version for later changes. */
export async function exportVault(vault: Vault): Promise<string> {
  const entries = Object.entries(vault) as [string, Cell<unknown>][];
  const data = await Promise.all(entries.map(async ([name, cell]) => [name, await cell.get()] as const));
  return JSON.stringify({ app: 'RoNoscez', version: 1, data: Object.fromEntries(data) }, null, 2);
}

/**
 * Reads a backup. Everything is checked before anything is written, so a bad
 * file changes nothing. Returns false when the file cannot be used.
 */
export async function importVault(vault: Vault, text: string): Promise<boolean> {
  const cells = Object.entries(vault) as [string, Cell<unknown>][];
  const ready: (() => Promise<void>)[] = [];
  try {
    const file = obj({ app: oneOf('RoNoscez'), version: num, data: record((value) => value) })(JSON.parse(text));
    if (file.version !== 1) return false;
    for (const [name, cell] of cells) {
      if (!Object.hasOwn(file.data, name)) continue;
      const value = cell.parse(file.data[name]);
      ready.push(() => cell.set(value));
    }
  } catch {
    return false;
  }
  await Promise.all(ready.map((write) => write()));
  return true;
}
