import { type Parser, ShapeError } from './schema.ts';

export type ApiFailure = 'network' | 'signedOut' | 'forbidden' | 'missing' | 'busy' | 'server' | 'shape';

export class ApiError extends Error {
  override name = 'ApiError';
  readonly kind: ApiFailure;
  readonly status: number;

  constructor(kind: ApiFailure, url: string, status = 0) {
    super(`${kind}${status ? ` (${status})` : ''}: ${new URL(url).pathname}`);
    this.kind = kind;
    this.status = status;
  }
}

export interface HttpOptions {
  fetch: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** The token that Roblox puts in the page, if there is one. */
  token?: () => string | null;
}

export interface RequestOptions {
  /** How long an answer may be used again, in milliseconds. */
  ttl?: number;
  /** The experience that the question is about, for the few services that want it in a header. */
  universeId?: number;
  signal?: AbortSignal | undefined;
  /** Asks Roblox itself, whatever is remembered here or in the browser. For what a change is based on. */
  fresh?: boolean;
}

interface PostOptions {
  signal?: AbortSignal | undefined;
  /**
   * Goes out at once and one time, or not at all. For a change: by the time that Roblox is less busy, or has handed
   * out a new token, what it is based on may not be true any more.
   */
  once?: boolean;
}

interface Sending {
  callers: Callers;
  body?: string;
  universeId?: number | undefined;
  once?: boolean | undefined;
  fresh?: boolean | undefined;
}

/** How many are still waiting for an answer. */
interface Callers {
  count: number;
}

interface Asked {
  callers: Callers;
  body: Promise<unknown>;
}

interface Entry extends Asked {
  until: number;
}

interface Lane {
  running: number;
  queue: (() => void)[];
  quietUntil: number;
}

const PER_HOST = 6;
const MAX_CACHED = 400;
const RETRIES = 2;
/** For a pause that Roblox asks for, and for an answer that may never come. */
const LONGEST_WAIT = 30_000;

/**
 * The only way out to the network.
 *
 * It talks to roblox.com hosts and nothing else, shares one request between
 * everyone who asks for the same thing, and backs off a whole host as soon as
 * Roblox says that it is too much.
 */
export class Http {
  #options: HttpOptions;
  #cache = new Map<string, Entry>();
  #lanes = new Map<string, Lane>();
  #csrf: string | null = null;

  constructor(options: HttpOptions) {
    this.#options = options;
  }

  async get<T>(url: string, parse: Parser<T>, { ttl = 30_000, universeId, signal, fresh }: RequestOptions = {}): Promise<T> {
    signal?.throwIfAborted();
    if (fresh) {
      const callers = { count: 0 };
      return read(url, parse, await waitFor({ callers, body: this.#send('GET', url, { callers, fresh }) }, signal));
    }
    const now = this.#options.now();
    const key = universeId ? `${url}#${universeId}` : url;
    let entry = this.#cache.get(key);
    if (!entry || entry.until <= now) {
      const callers = { count: 0 };
      entry = { until: now + ttl, callers, body: this.#send('GET', url, { callers, universeId }) };
      this.#remember(key, entry);
    }
    return read(url, parse, await waitFor(entry, signal));
  }

  async post<T>(url: string, body: unknown, parse: Parser<T>, { signal, once }: PostOptions = {}): Promise<T> {
    signal?.throwIfAborted();
    const callers = { count: 0 };
    const sending = { callers, body: JSON.stringify(body), once };
    return read(url, parse, await waitFor({ callers, body: this.#send('POST', url, sending) }, signal));
  }

  /** Forgets answers, for use behind a Refresh button. */
  forget(prefix = ''): void {
    for (const url of this.#cache.keys()) if (url.startsWith(prefix)) this.#cache.delete(url);
  }

  #remember(key: string, entry: Entry): void {
    this.#cache.delete(key);
    this.#cache.set(key, entry);
    if (this.#cache.size > MAX_CACHED) this.#cache.delete(this.#cache.keys().next().value as string);
    entry.body.catch(() => {
      if (this.#cache.get(key) === entry) this.#cache.delete(key);
    });
  }

  async #send(method: 'GET' | 'POST', url: string, sending: Sending): Promise<unknown> {
    const { host, protocol } = new URL(url);
    if (protocol !== 'https:' || !/^[a-z]+\.roblox\.com$/.test(host)) throw new ApiError('forbidden', url);
    const lane = this.#lane(host);
    if (sending.once && (lane.running >= PER_HOST || lane.quietUntil > this.#options.now())) throw new ApiError('busy', url);
    await this.#enter(lane);
    try {
      // Everyone who asked may have left the page while this waited in line.
      if (sending.callers.count === 0) throw new ApiError('network', url);
      return await this.#attempt(lane, method, url, sending);
    } finally {
      // Hand the place straight to the next in line, so that a newcomer cannot
      // slip in between.
      const next = lane.queue.shift();
      if (next) next();
      else lane.running--;
    }
  }

  async #attempt(lane: Lane, method: 'GET' | 'POST', url: string, sending: Sending): Promise<unknown> {
    let refreshed = false;
    for (let tries = 0; ; tries++) {
      const wait = lane.quietUntil - this.#options.now();
      if (wait > 0) await this.#options.sleep(wait);
      const response = await this.#fetch(method, url, sending);
      if (response.ok) return await response.json().catch(() => undefined);

      const token = response.headers.get('x-csrf-token');
      if (response.status === 403 && token && !refreshed) {
        this.#csrf = token;
        if (sending.once) throw new ApiError('forbidden', url, response.status);
        refreshed = true;
        tries--;
        continue;
      }
      const temporary = response.status === 429 || response.status >= 500;
      // A POST may have worked even though the answer got lost, so only repeat
      // it when Roblox says that it was turned away.
      const repeat = !sending.once && (response.status === 429 || method === 'GET');
      const pause = this.#pause(response.headers.get('retry-after'), tries);
      // Also after the last try, because others are waiting to ask the same host.
      if (response.status === 429) lane.quietUntil = this.#options.now() + pause;
      if (temporary && repeat && tries < RETRIES) {
        if (response.status !== 429) await this.#options.sleep(pause);
        continue;
      }
      throw new ApiError(kindOf(response.status), url, response.status);
    }
  }

  async #fetch(method: 'GET' | 'POST', url: string, { body, universeId, fresh }: Sending): Promise<Response> {
    const headers: Record<string, string> = {};
    if (universeId) headers['roblox-universe-id'] = String(universeId);
    if (method === 'POST') {
      headers['content-type'] = 'application/json';
      const token = this.#csrf ?? this.#options.token?.();
      if (token) headers['x-csrf-token'] = token;
    }
    try {
      return await this.#options.fetch(url, {
        method,
        headers,
        credentials: 'include',
        // The token must never follow a redirect to somewhere else.
        redirect: 'error',
        signal: AbortSignal.timeout(LONGEST_WAIT),
        ...(body && { body }),
        ...(fresh && { cache: 'no-store' as const }),
      });
    } catch {
      throw new ApiError('network', url);
    }
  }

  #pause(retryAfter: string | null, tries: number): number {
    const seconds = Number(retryAfter);
    const wait = seconds > 0 ? seconds * 1000 : 1000 * 3 ** tries;
    return Math.min(wait, LONGEST_WAIT);
  }

  #lane(host: string): Lane {
    let lane = this.#lanes.get(host);
    if (!lane) {
      lane = { running: 0, queue: [], quietUntil: 0 };
      this.#lanes.set(host, lane);
    }
    return lane;
  }

  async #enter(lane: Lane): Promise<void> {
    if (lane.running >= PER_HOST) await new Promise<void>((go) => lane.queue.push(go));
    else lane.running++;
  }
}

function kindOf(status: number): ApiFailure {
  if (status === 401) return 'signedOut';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'busy';
  return status >= 500 ? 'server' : 'missing';
}

function read<T>(url: string, parse: Parser<T>, body: unknown): T {
  try {
    return parse(body);
  } catch (error) {
    if (error instanceof ShapeError) throw new ApiError('shape', url);
    throw error;
  }
}

async function waitFor({ callers, body }: Asked, signal?: AbortSignal): Promise<unknown> {
  callers.count++;
  try {
    return await untilAborted(body, signal);
  } finally {
    callers.count--;
  }
}

/** Work that needs many answers. Once it is over, or one of them fails, the rest is not asked for any more. */
export async function together<T>(signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const over = new AbortController();
  try {
    return await work(AbortSignal.any([signal, over.signal]));
  } finally {
    over.abort();
  }
}

/** Lets one caller walk away without stopping the request for the others. */
export function untilAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}
