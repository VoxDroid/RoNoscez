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
  /** For the few things that Roblox says only in a page. */
  as?: 'json' | 'text';
}

interface PostOptions {
  signal?: AbortSignal | undefined;
}

interface Sending {
  callers: Callers;
  /** Ends when nobody waits for it any more. */
  signal: AbortSignal;
  body?: string;
  universeId?: number | undefined;
  as?: 'json' | 'text';
}

/** How many are still waiting for an answer. */
interface Callers {
  count: number;
}

interface Asked {
  callers: Callers;
  body: Promise<unknown>;
  /** For when the last one who asked is gone. */
  leave: () => void;
}

interface Entry extends Asked {
  /** When Roblox was asked, and until when that may be used again. */
  at: number;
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
/** For a pause that Roblox asks for. */
const LONGEST_WAIT = 30_000;
/** For an answer that may never come. Roblox leaves some questions open when it gets many. */
const PATIENCE = 12_000;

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

  async get<T>(
    url: string,
    parse: Parser<T>,
    { ttl = 30_000, universeId, signal, as = 'json' }: RequestOptions = {},
  ): Promise<T> {
    signal?.throwIfAborted();
    const now = this.#options.now();
    const key = universeId ? `${url}#${universeId}` : url;
    let entry = this.#cache.get(key);
    // Whoever wants something newer than others did gets it.
    const age = entry ? now - entry.at : 0;
    // Less than nothing is the clock of the computer being set back.
    if (!entry || entry.until <= now || age >= ttl || age < 0) {
      entry = { at: now, until: now + ttl, ...this.#ask('GET', url, { universeId, as }) };
      this.#remember(key, entry);
    }
    return read(url, parse, await waitFor(entry, signal));
  }

  async post<T>(url: string, body: unknown, parse: Parser<T>, { signal }: PostOptions = {}): Promise<T> {
    signal?.throwIfAborted();
    return read(url, parse, await waitFor(this.#ask('POST', url, { body: JSON.stringify(body) }), signal));
  }

  #ask(method: 'GET' | 'POST', url: string, what: Pick<Sending, 'body' | 'universeId' | 'as'>): Asked {
    const callers = { count: 0 };
    const over = new AbortController();
    return { callers, leave: () => over.abort(), body: this.#send(method, url, { ...what, callers, signal: over.signal }) };
  }

  /** Forgets answers, for use behind a Refresh button. */
  forget(prefix = ''): void {
    for (const url of this.#cache.keys()) if (url.startsWith(prefix)) this.#cache.delete(url);
  }

  #remember(key: string, entry: Entry): void {
    this.#cache.delete(key);
    this.#cache.set(key, entry);
    if (this.#cache.size > MAX_CACHED) this.#cache.delete(this.#cache.keys().next().value as string);
    const drop = () => {
      if (this.#cache.get(key) === entry) this.#cache.delete(key);
    };
    const { leave } = entry;
    // At once, so that nobody joins a question that is being called off.
    entry.leave = () => {
      drop();
      leave();
    };
    entry.body.then(() => (entry.leave = () => undefined), drop);
  }

  async #send(method: 'GET' | 'POST', url: string, sending: Sending): Promise<unknown> {
    const { host, protocol } = new URL(url);
    if (protocol !== 'https:' || !/^[a-z]+\.roblox\.com$/.test(host)) throw new ApiError('forbidden', url);
    const lane = this.#lane(host);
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
      // The clock of a computer can be set back in the meantime.
      const wait = Math.min(lane.quietUntil - this.#options.now(), LONGEST_WAIT);
      if (wait > 0) await this.#options.sleep(wait);
      const answer = await this.#fetch(method, url, sending).catch((error: unknown) => {
        // Asking again mostly gets an answer at once, if somebody still wants to know.
        if (method === 'GET' && tries === 0 && sending.callers.count > 0) return null;
        throw error;
      });
      if (!answer) continue;
      const { response, body } = answer;
      if (response.ok) return body;

      const token = response.headers.get('x-csrf-token');
      if (response.status === 403 && token && !refreshed) {
        this.#csrf = token;
        refreshed = true;
        tries--;
        continue;
      }
      const temporary = response.status === 429 || response.status >= 500;
      // A POST may have worked even though the answer got lost, so only repeat
      // it when Roblox says that it was turned away.
      const repeat = response.status === 429 || method === 'GET';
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

  /** An answer that breaks off in the middle is none. */
  async #fetch(
    method: 'GET' | 'POST',
    url: string,
    { body, universeId, signal, as = 'json' }: Sending,
  ): Promise<{ response: Response; body?: unknown }> {
    const headers: Record<string, string> = {};
    if (universeId) headers['roblox-universe-id'] = String(universeId);
    if (method === 'POST') {
      headers['content-type'] = 'application/json';
      const token = this.#csrf ?? this.#options.token?.();
      if (token) headers['x-csrf-token'] = token;
    }
    try {
      const response = await this.#options.fetch(url, {
        method,
        headers,
        credentials: 'include',
        // The token must never follow a redirect to somewhere else.
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)]),
        ...(body && { body }),
      });
      return response.ok ? { response, body: (await response[as]()) as unknown } : { response };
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

async function waitFor(asked: Asked, signal?: AbortSignal): Promise<unknown> {
  const { callers, body } = asked;
  callers.count++;
  try {
    return await untilAborted(body, signal);
  } finally {
    callers.count--;
    if (callers.count === 0) asked.leave();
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
