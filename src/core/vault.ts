import { latest, type Seen } from './online.ts';
import { bool, type Infer, id, map, maybe, num, obj, oneOf, or, type Parser, record, some, str } from './schema.ts';

import type { Spent } from './spent.ts';

export const LONGEST_NAME = 200;
export const LONGEST_NOTE = 2000;
const MOST_NAMES = 200;
/** More than the browser lets an extension save, so that every backup fits. */
const LARGEST_BACKUP = 20_000_000;
/** How long to wait for another tab before going on without it. */
const PATIENCE = 1000;
const NOTE = 'note:';

export interface CellOptions {
  /** Called when something could not be saved, as with a full disk. */
  failed?: (() => void) | undefined;
  /** Leaves what is saved as it is. */
  frozen?: boolean;
}

/**
 * Tabs share the storage, so a change waits until other tabs are done with theirs.
 * These locks belong to the website, though. A page that holds on to one can make
 * a change wait, but not stop it.
 */
async function alone<T>(name: string, work: () => Promise<T>): Promise<T> {
  const { locks } = navigator as { locks?: LockManager };
  const release = locks && (await hold(locks, `ronoscez:${name}`));
  try {
    return await work();
  } finally {
    release?.();
  }
}

/** Firefox lets pages and their objects call something of an extension only if it was handed to them. */
declare const exportFunction: (<F>(work: F, to: Window) => F) | undefined;

/** Waits for a lock, and gives what lets go of it. Without an answer it gives nothing, and the work goes on without one. */
function hold(locks: LockManager, name: string): Promise<(() => void) | null> {
  const firefox = typeof exportFunction === 'function';
  const hand = <F>(work: F): F => (firefox ? exportFunction(work, window) : work);
  // The lock belongs to the page, so in Firefox the promise that keeps it has to be one of the page as well.
  const PagePromise = firefox ? (window as unknown as { Promise: PromiseConstructor }).Promise : Promise;
  return new Promise((resolve) => {
    let release: () => void;
    const held = new PagePromise<void>(
      hand((done: () => void) => {
        release = done;
      }),
    );
    const begin = () => {
      resolve(release);
      return held;
    };
    locks.request(name, { signal: AbortSignal.timeout(PATIENCE) }, hand(begin)).catch(hand(() => resolve(null)));
  });
}

/** One saved value, checked every time it is read or written. */
export class Cell<T> {
  readonly key: string;
  readonly parse: Parser<T>;
  #empty: T;
  #area: chrome.storage.StorageArea;
  #options: CellOptions;
  #tail: Promise<unknown> = Promise.resolve();

  constructor(area: chrome.storage.StorageArea, key: string, parse: Parser<T>, empty: T, options: CellOptions = {}) {
    this.#area = area;
    this.key = key;
    this.parse = parse;
    this.#empty = empty;
    this.#options = options;
  }

  get frozen(): boolean {
    return this.#options.frozen === true;
  }

  async get(): Promise<T> {
    const stored = await this.#area.get(this.key);
    return this.#read(stored[this.key]);
  }

  async set(value: T): Promise<void> {
    if (!this.frozen) await this.#tell(() => this.#write(value));
  }

  /** Forgets it. Somebody asks for that, so it also works where nothing is written down. */
  clear(): Promise<void> {
    return this.#tell(() => this.#area.remove(this.key));
  }

  /** Changes run one after the other, so that two quick ones both count. */
  update(change: (value: T) => T): Promise<T> {
    const work = async () => {
      const value = change(await this.get());
      if (!this.frozen) await this.#write(value);
      return value;
    };
    const next = this.#tail.then(() => this.#tell(() => alone(this.key, work)));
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

  async #write(value: T): Promise<void> {
    // What is empty does not need to be saved.
    if (value === this.#empty) await this.#area.remove(this.key);
    else await this.#area.set({ [this.key]: this.parse(value) });
  }

  /** Reading can fail too: after an update of the extension, old tabs lose their storage. */
  async #tell<R>(work: () => Promise<R>): Promise<R> {
    try {
      return await work();
    } catch (error) {
      this.#options.failed?.();
      throw error;
    }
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

/** Text that is cut off where it gets too long. */
const upTo = (longest: number) => map(str, (value) => value.slice(0, longest));
/** A list without its odd entries, cut off where it gets too long. */
const few = <T>(entry: Parser<T>, most: number) => map(some(entry), (list) => list.slice(0, most));

const name = upTo(LONGEST_NAME);
// Before 0.4.0, a tile could hand over more than the name, in lines after it.
const experience = obj({ universeId: id, placeId: id, name: map(name, (text) => text.split('\n')[0] as string) });
const joined = obj({ placeId: id, serverId: name, name, at: num });
const item = obj({ id, type: oneOf('Asset', 'Bundle'), name, at: num });
const friend = obj({ id, name });
const listed = obj({ id, name, gone: bool, at: num });
const before = obj({ was: or(name, undefined) });
/** `was` is the name from before, and only a change of a name has one. */
const change: Parser<Infer<typeof listed> & { was?: string }> = (value, path) => {
  const read = listed(value, path);
  const { was } = before(value, path);
  return was === undefined ? read : { ...read, was };
};
/** `named` says that the names were looked up again. Before 0.3.0, each stayed as it was at first. */
const watch = obj({ userId: id, at: num, named: or(bool, false), friends: few(friend, 5000), changes: few(change, 200) });

const folder = obj({ name, ids: few(id, 1000), closed: or(bool, false) });
export type Folder = Infer<typeof folder>;
export const MOST_FOLDERS = 50;

/** An item whose price somebody wants to follow, with what it cost then. Null when it was not for sale. */
/** `full` says that it is the price without a membership. Before 0.3.0, it was what somebody would have paid. */
const watched = obj({ id, type: oneOf('Asset', 'Bundle'), name, price: maybe(num), at: num, full: or(bool, false) });
export type Watched = Infer<typeof watched>;
export const MOST_WATCHED = 500;
/** As many as Roblox lets anybody have. */
const MOST_FRIENDS = 1000;

/** The latest times only, so that this does not grow for ever. */
const MOST_VISITS = 500;
const visits: Parser<Record<string, number>> = map(record(num), (all) =>
  Object.fromEntries(
    Object.entries(all)
      .sort(([, a], [, b]) => b - a)
      .slice(0, MOST_VISITS),
  ),
);

/** The friends who come first, and labels for friends. Each label is a name and who has it. */
const circle = obj({ favorites: few(id, MOST_FRIENDS), labels: few(folder, MOST_FOLDERS) });
export type Circle = Infer<typeof circle>;
const MOST_ACCOUNTS = 20;
const circles = map(record(circle), (all) => Object.fromEntries(Object.entries(all).slice(0, MOST_ACCOUNTS)));

const arrangement = obj({ order: few(name, 200), hidden: few(name, 200) });

const sighting = obj({ at: num, game: maybe(name), placeId: maybe(id) });
const seen: Parser<Seen> = obj({ userId: maybe(id), at: num, asked: or(num, 0), people: map(record(sighting), latest) });
const UNASKED: { userId: number | null; language: string; at: number } = { userId: null, language: '', at: 0 };
const NOBODY: Seen = { userId: null, at: 0, asked: 0, people: {} };

/** More than the longest history that we know of, and a third of what a browser lets an extension save. */
export const MOST_BOUGHT = 20_000;
const bought = obj({
  at: num,
  amount: num,
  tickets: num,
  type: name,
  id: num,
  name,
  place: name,
  universe: num,
  who: name,
});
const spent: Parser<Spent> = obj({ userId: maybe(id), at: num, list: few(bought, MOST_BOUGHT) });
const NOTHING: Spent = { userId: null, at: 0, list: [] };

/** In the form that a text box gives it back, so that the two can be compared. */
const note = map(str, (text) => text.replace(/\r\n?/g, '\n').slice(0, LONGEST_NOTE).trim());
/** Notes by what they are about, without entries that cannot be ours. */
const notes = map(record(note), (all) =>
  Object.fromEntries(
    Object.entries(all).filter(([about, text]) => /^(profile|experience|community):\d{1,16}$/.test(about) && text),
  ),
);

/** By name, and no more than anybody can need. */
const named = <T>(entry: Parser<T>, most = MOST_NAMES) =>
  map(record(entry), (all) =>
    Object.fromEntries(
      Object.entries(all)
        .filter(([about]) => about.length <= LONGEST_NAME)
        .slice(0, most),
    ),
  );

export const LONGEST_WORD = 50;
export const MOST_WORDS = 300;
export const MOST_MAKERS = 100;
/** How many experiences of one creator are hidden. The newest come first. */
export const MOST_PLACES = 500;
/** Somebody whose experiences are all hidden, with the ones that they had when Roblox was last asked. */
const maker = obj({ id, type: oneOf('User', 'Group'), name, places: few(id, MOST_PLACES), at: num });
export type Maker = Infer<typeof maker>;
/** An empty word is in every name. */
const words = map(few(upTo(LONGEST_WORD), MOST_WORDS), (all) => all.filter((word) => word.trim()));
const rules = obj({ words, makers: few(maker, MOST_MAKERS) });
export type Rules = Infer<typeof rules>;

const NO_PRICE = { at: 0, price: null };
const pack = obj({ code: str, robux: num, amount: num });
/** Without a price that makes sense, Roblox is asked again. */
const price = map(obj({ at: num, price: maybe(pack) }), (known) =>
  !known.price || (/^[A-Z]{3}$/.test(known.price.code) && known.price.robux > 0 && known.price.amount > 0) ? known : NO_PRICE,
);

const LONGEST_OPTION = 40;
const MOST_OPTIONS = 20;
const option = upTo(LONGEST_OPTION);
const optionValue: Parser<string | boolean> = (value, path) => (typeof value === 'boolean' ? value : option(value, path));

export interface VaultOptions {
  failed?: () => void;
  /** In a private window nothing about where someone has been is written down. */
  incognito?: boolean;
}

/** Everything that RoNoscez keeps. All of it stays in this browser. */
export function createVault(area: chrome.storage.StorageArea, { failed, incognito = false }: VaultOptions = {}) {
  const chosen = { failed };
  const history = { failed, frozen: incognito };
  /** Nobody asked for it, and it is found out again next time. */
  const aside = { frozen: incognito };
  return {
    settings: new Cell(area, 'settings', named(named(optionValue, MOST_OPTIONS)), {}, chosen),
    pins: new Cell(area, 'pins', few(experience, 500), [], chosen),
    hidden: new Cell(area, 'hidden', few(experience, 500), [], chosen),
    /** Words and creators that hide experiences. */
    rules: new Cell(area, 'rules', rules, { words: [], makers: [] }, chosen),
    servers: new Cell(area, 'servers', few(joined, 20), [], history),
    items: new Cell(area, 'items', few(item, 24), [], history),
    /** Items whose price is followed. */
    watched: new Cell(area, 'watched', few(watched, MOST_WATCHED), [], chosen),
    /** When the page of each experience was last opened, to tell what is new since then. */
    visits: new Cell(area, 'visits', visits, {}, history),
    /** Folders for pinned experiences. */
    shelves: new Cell(area, 'shelves', few(folder, MOST_FOLDERS), [], chosen),
    /** Favorite friends and labels, by the account that chose them. */
    circles: new Cell(area, 'circles', circles, {}, chosen),
    rows: new Cell(area, 'rows', arrangement, { order: [], hidden: [] }, chosen),
    menu: new Cell(area, 'menu', arrangement, { order: [], hidden: [] }, chosen),
    /** The parts of pages that are left out, by the kind of page. */
    tidy: new Cell(area, 'tidy', named(few(name, 100)), {}, chosen),
    /** Folders in the list of your communities. */
    folders: new Cell(area, 'folders', few(folder, MOST_FOLDERS), [], chosen),
    /** How the pages were left: the menu folded, the communities sorted, a folder of pins open. */
    view: new Cell(
      area,
      'view',
      obj({ folded: or(bool, false), communities: or(name, 'name'), shelf: or(name, '') }),
      { folded: false, communities: 'name', shelf: '' },
      chosen,
    ),
    /** Whether streamer mode was ever on. Then its switch is in the menu behind the gear. Written on every page, so without a message. */
    streamed: new Cell(area, 'streamed', bool, false),
    /** The language of the texts, if somebody chose one here. Otherwise it is the one of Roblox. */
    language: new Cell(area, 'language', name, '', chosen),
    /** The language in the settings of the account, for those that Roblox does not show its pages in. */
    account: new Cell(area, 'account', obj({ userId: maybe(id), language: name, at: num }), UNASKED, aside),
    /** What Roblox asks for Robux where this browser is, looked up once a day. */
    price: new Cell(area, 'price', price, NO_PRICE, aside),
    /** What Roblox was last spoken in, for the settings page: that one cannot see it. */
    spoken: new Cell(area, 'spoken', name, '', aside),
    /** One entry for each account that was used in this browser. */
    friends: new Cell(area, 'friends', few(watch, 10), [], history),
    /** When friends were last seen online. */
    seen: new Cell(area, 'seen', seen, NOBODY, history),
    /** What an account spent, so that it does not have to be read again. */
    spent: new Cell(area, 'spent', spent, NOTHING, history),
    /** Every note is saved on its own, so that saving one can never touch another. */
    note: (about: string) => new Cell(area, NOTE + about, note, '', chosen),
    async notes(): Promise<Record<string, string>> {
      const mine = Object.entries(await area.get(null)).filter(([key, text]) => key.startsWith(NOTE) && typeof text === 'string');
      return notes(Object.fromEntries(mine.map(([key, text]) => [key.slice(NOTE.length), text])), 'notes');
    },
  };
}

export type Vault = ReturnType<typeof createVault>;

/** Puts an entry first, drops an older copy of it and keeps the list short. */
export function promote<T>(list: readonly T[], entry: T, same: (other: T) => boolean, limit: number): T[] {
  return [entry, ...list.filter((other) => !same(other))].slice(0, limit);
}

const cellsOf = (vault: Vault): Cell<unknown>[] =>
  Object.values(vault).filter((part) => part instanceof Cell) as unknown as Cell<unknown>[];

/** A backup file: every cell by name and all notes, plus a version for later changes. */
export async function exportVault(vault: Vault): Promise<string> {
  const data = await Promise.all(cellsOf(vault).map(async (cell) => [cell.key, await cell.get()] as const));
  return JSON.stringify({ app: 'RoNoscez', version: 1, data: { ...Object.fromEntries(data), notes: await vault.notes() } });
}

/** Whether something in a list, or a note, could not be read. What RoNoscez saved itself can always be. */
function lost(raw: unknown, read: unknown): boolean {
  if (Array.isArray(raw))
    return raw.length !== (read as unknown[]).length || raw.some((entry, at) => lost(entry, (read as unknown[])[at]));
  if (typeof raw !== 'object' || raw === null) return false;
  const known = read as Record<string, unknown>;
  return Object.entries(raw).some(([key, value]) => Object.hasOwn(known, key) && lost(value, known[key]));
}

/**
 * Reads a backup. Everything is checked first and then written in one go, so a
 * bad file changes nothing. Returns false when the file cannot be used, and
 * fails when a good one cannot be saved.
 */
export async function importVault(vault: Vault, area: chrome.storage.StorageArea, content: string): Promise<boolean> {
  if (content.length > LARGEST_BACKUP) return false;
  const next: Record<string, unknown> = {};
  let notesToo = false;
  try {
    const file = obj({ app: oneOf('RoNoscez'), version: num, data: record((value) => value) })(JSON.parse(content));
    if (file.version !== 1) return false;
    for (const { key, parse } of cellsOf(vault)) if (Object.hasOwn(file.data, key)) next[key] = parse(file.data[key]);
    if (lost(file.data, next)) return false;
    if (Object.hasOwn(file.data, 'notes')) {
      notesToo = true;
      const found = Object.entries(notes(file.data['notes'], 'notes'));
      if (found.length !== Object.keys(file.data['notes'] as object).length) return false;
      for (const [about, text] of found) next[NOTE + about] = text;
    }
  } catch {
    return false;
  }
  const old = notesToo ? Object.keys(await vault.notes()).map((about) => NOTE + about) : [];
  await area.set(next);
  await area.remove(old.filter((key) => !Object.hasOwn(next, key)));
  return true;
}

const SETTLED = 500;

/** Forgets everything, also what another tab was saving at that very moment. */
export async function eraseVault(area: chrome.storage.StorageArea): Promise<void> {
  await area.clear();
  await new Promise((resolve) => setTimeout(resolve, SETTLED));
  await area.clear();
}
