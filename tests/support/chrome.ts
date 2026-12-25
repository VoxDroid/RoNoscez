import en from '../../locales/en.json' with { type: 'json' };

type Changes = Record<string, chrome.storage.StorageChange>;

/** Event with the three methods that extensions use, plus `fire` for tests. */
export class FakeEvent<A extends unknown[]> {
  #listeners = new Set<(...values: A) => unknown>();
  addListener(listener: (...values: A) => unknown): void {
    this.#listeners.add(listener);
  }
  removeListener(listener: (...values: A) => unknown): void {
    this.#listeners.delete(listener);
  }
  fire(...values: A): void {
    for (const listener of [...this.#listeners]) listener(...values);
  }
  /** Sends a message as a page does: the listener gets a way to answer, and says whether it will use that later. */
  ask(message: unknown, answer: (value: unknown) => void): unknown {
    return [...this.#listeners].map((listener) => (listener as (...values: unknown[]) => unknown)(message, {}, answer))[0];
  }
  get size(): number {
    return this.#listeners.size;
  }
}

/** Storage that copies values in and out, as a browser does, and reports changes. */
export class FakeStorage {
  values: Record<string, unknown> = {};
  onChanged = new FakeEvent<[Changes]>();

  async get(key: string | null): Promise<Record<string, unknown>> {
    if (key === null) return structuredClone(this.values);
    return key in this.values ? { [key]: structuredClone(this.values[key]) } : {};
  }

  async remove(keys: string | string[]): Promise<void> {
    const changes: Changes = {};
    for (const key of [keys].flat()) {
      if (key in this.values) changes[key] = { oldValue: this.values[key] };
      delete this.values[key];
    }
    if (Object.keys(changes).length > 0) this.onChanged.fire(changes);
  }

  async set(entries: Record<string, unknown>): Promise<void> {
    const changes: Changes = {};
    for (const [key, value] of Object.entries(entries)) {
      const newValue = structuredClone(value);
      if (JSON.stringify(newValue) === JSON.stringify(this.values[key])) continue;
      changes[key] = { oldValue: this.values[key], newValue };
      this.values[key] = newValue;
    }
    if (Object.keys(changes).length > 0) this.onChanged.fire(changes);
  }

  async clear(): Promise<void> {
    const changes = Object.fromEntries(Object.entries(this.values).map(([key, oldValue]) => [key, { oldValue }]));
    this.values = {};
    if (Object.keys(changes).length > 0) this.onChanged.fire(changes);
  }

  get area(): chrome.storage.StorageArea {
    return this as unknown as chrome.storage.StorageArea;
  }
}

export interface FakeChrome {
  tabs: { create: (what: { url: string }) => Promise<unknown> };
  storage: { local: FakeStorage };
  runtime: {
    id: string;
    getURL: (path: string) => string;
    onInstalled: FakeEvent<[{ reason: string }]>;
    onMessage: FakeEvent<[unknown]>;
    openOptionsPage: () => Promise<void>;
    sendMessage: (message: unknown) => Promise<void>;
    getManifest: () => { version: string };
    onStartup: FakeEvent<[]>;
  };
  alarms: {
    onAlarm: FakeEvent<[{ name: string }]>;
    set: Map<string, number>;
    get: (name: string) => Promise<{ name: string } | undefined>;
    create: (name: string, info: { periodInMinutes: number }) => Promise<void>;
    clear: (name: string) => Promise<boolean>;
  };
  permissions: {
    onRemoved: FakeEvent<[]>;
    /** Whether the optional permission is there, and what the person says when asked. */
    granted: boolean;
    answer: boolean;
    contains: () => Promise<boolean>;
    request: (asked: chrome.permissions.Permissions) => Promise<boolean>;
    remove: () => Promise<boolean>;
  };
  i18n: { getMessage: (key: string, values?: string[]) => string; getUILanguage: () => string };
}

export function fakeChrome(): FakeChrome {
  const alarms: FakeChrome['alarms'] = {
    onAlarm: new FakeEvent(),
    set: new Map(),
    get: async (name) => (alarms.set.has(name) ? { name } : undefined),
    create: async (name, { periodInMinutes }) => void alarms.set.set(name, periodInMinutes),
    clear: async (name) => alarms.set.delete(name),
  };
  const permissions: FakeChrome['permissions'] = {
    onRemoved: new FakeEvent(),
    granted: false,
    answer: true,
    contains: async () => permissions.granted,
    request: async () => {
      permissions.granted ||= permissions.answer;
      return permissions.granted;
    },
    remove: async () => {
      permissions.granted = false;
      permissions.onRemoved.fire();
      return true;
    },
  };
  return {
    alarms,
    permissions,
    tabs: { create: async () => undefined },
    storage: { local: new FakeStorage() },
    runtime: {
      id: 'made-up',
      getURL: (path) => `chrome-extension://made-up/${path}`,
      onInstalled: new FakeEvent(),
      onMessage: new FakeEvent(),
      openOptionsPage: async () => undefined,
      sendMessage: async () => undefined,
      getManifest: () => ({ version: '0.1.0' }),
      onStartup: new FakeEvent(),
    },
    i18n: {
      getMessage: (key, values = []) =>
        ((en as Record<string, string>)[key] ?? '').replace(/\$([1-9])/g, (_, index) => values[Number(index) - 1] ?? ''),
      getUILanguage: () => 'en-US',
    },
  };
}
