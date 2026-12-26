import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, Http, together, untilAborted } from '../../../src/core/http.ts';
import { num, obj } from '../../../src/core/schema.ts';
import { FakeRoblox, status } from '../../support/roblox.ts';

const URL_A = 'https://games.roblox.com/a';
const value = obj({ n: num });

let time: number;
let slept: number[];
let token: string | null;

function setup(routes: Record<string, unknown>) {
  const roblox = new FakeRoblox(routes);
  const http = new Http({
    fetch: roblox.fetch as typeof fetch,
    now: () => time,
    sleep: async (ms) => {
      slept.push(ms);
      time += ms;
    },
    token: () => token,
  });
  return { roblox, http };
}

beforeEach(() => {
  time = 1_000_000;
  slept = [];
  token = null;
});

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => expect.unreachable('should have failed'),
    (error) => error,
  );

describe('where requests may go', () => {
  it.each([
    'https://example.com/a',
    'http://games.roblox.com/a',
    'https://games.roblox.com.evil.example/a',
    'https://evilroblox.com/a',
    'https://roblox.com/a',
    'https://a.b.roblox.com/a',
    'https://games.roblox.com:8443/a',
  ])('refuses %s without asking anyone', async (url) => {
    const { http, roblox } = setup({});
    const error = await failure(http.get(url, value));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe('forbidden');
    expect(roblox.calls).toHaveLength(0);
  });
});

describe('answers', () => {
  it('parses what came back', async () => {
    const { http, roblox } = setup({ 'games /a': { n: 5 } });
    expect(await http.get(URL_A, value)).toEqual({ n: 5 });
    expect(roblox.calls[0]?.method).toBe('GET');
    expect(roblox.calls[0]?.headers).toEqual({});
  });

  it.each([
    [401, 'signedOut'],
    [403, 'forbidden'],
    [404, 'missing'],
    [400, 'missing'],
    [429, 'busy'],
    [500, 'server'],
    [503, 'server'],
  ])('calls status %i "%s"', async (code, kind) => {
    const { http } = setup({ 'games /a': status(code) });
    const error = await failure(http.get(URL_A, value));
    expect(error).toMatchObject({ name: 'ApiError', kind, status: code });
    expect(error.message).toBe(`${kind} (${code}): /a`);
  });

  it('says when Roblox could not be reached', async () => {
    const { http } = setup({
      'games /a': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    expect((await failure(http.get(URL_A, value))).message).toBe('network: /a');
  });

  it('says when the answer looks different', async () => {
    const { http } = setup({ 'games /a': { n: 'five' } });
    expect((await failure(http.get(URL_A, value))).kind).toBe('shape');
  });

  it.each([
    ['is a page instead of data', () => new Response('<html>')],
    ['breaks off in the middle', () => new Response(new ReadableStream({ start: (stream) => stream.error(new Error('gone')) }))],
  ])('an answer that %s is none: it is asked for once more, and not kept', async (_, broken) => {
    const { http, roblox } = setup({ 'games /a': broken });
    expect((await failure(http.get(URL_A, value, { ttl: 1e9 }))).kind).toBe('network');
    expect(roblox.calls).toHaveLength(2);
    roblox.routes['games /a'] = { n: 1 };
    expect(await http.get(URL_A, value)).toEqual({ n: 1 });
  });

  it('does not hide a mistake in our own code', async () => {
    const { http } = setup({ 'games /a': {} });
    const parse = () => {
      throw new RangeError('bug');
    };
    expect(await failure(http.get(URL_A, parse))).toBeInstanceOf(RangeError);
  });
});

describe('saving answers', () => {
  it('asks again for somebody who wants a newer answer than the one before', async () => {
    const { http, roblox } = setup({ 'games /a': { n: 1 } });
    await http.get(URL_A, value, { ttl: 1000 });
    time += 50;
    await http.get(URL_A, value, { ttl: 100 });
    expect(roblox.calls).toHaveLength(1);
    roblox.routes['games /a'] = { n: 2 };
    expect(await http.get(URL_A, value, { ttl: 20 })).toEqual({ n: 2 });
  });

  it('asks again when the clock was set back, rather than keeping an answer for far too long', async () => {
    const { http, roblox } = setup({ 'games /a': { n: 1 } });
    await http.get(URL_A, value, { ttl: 100 });
    roblox.routes['games /a'] = { n: 2 };
    time -= 600_000;
    expect(await http.get(URL_A, value, { ttl: 100 })).toEqual({ n: 2 });
    // From then on, the answer counts from the new time.
    await http.get(URL_A, value, { ttl: 100 });
    expect(roblox.calls).toHaveLength(2);
  });

  it('asks once for callers at the same moment and until the time is up', async () => {
    const { http, roblox } = setup({ 'games /a': { n: 1 } });
    await Promise.all([http.get(URL_A, value, { ttl: 100 }), http.get(URL_A, value, { ttl: 100 })]);
    time += 99;
    await http.get(URL_A, value);
    expect(roblox.calls).toHaveLength(1);
    time += 1;
    await http.get(URL_A, value);
    expect(roblox.calls).toHaveLength(2);
  });

  it('does not save failures', async () => {
    const { http, roblox } = setup({ 'games /a': status(404) });
    await failure(http.get(URL_A, value));
    roblox.routes['games /a'] = { n: 2 };
    expect(await http.get(URL_A, value)).toEqual({ n: 2 });
  });

  it('a late failure does not throw away a newer answer', async () => {
    let fail = (_: Error) => {};
    const { http, roblox } = setup({ 'games /a': () => new Promise((_, reject) => (fail = reject)) });
    const first = failure(http.get(URL_A, value));
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    http.forget();
    roblox.routes['games /a'] = { n: 3 };
    await http.get(URL_A, value);
    roblox.routes['games /a'] = status(404);
    fail(new Error('late'));
    await first;
    expect(await http.get(URL_A, value)).toEqual({ n: 3 });
    expect(roblox.calls).toHaveLength(3);
  });

  it('forgets only what it is told to', async () => {
    const { http, roblox } = setup({ 'games /a': { n: 1 }, 'users /b': { n: 1 } });
    const other = 'https://users.roblox.com/b';
    await http.get(URL_A, value);
    await http.get(other, value);
    http.forget('https://games.roblox.com/');
    await http.get(URL_A, value);
    await http.get(other, value);
    expect(roblox.to('games /a')).toHaveLength(2);
    expect(roblox.to('users /b')).toHaveLength(1);
  });

  it('never keeps more than 400 answers and drops the oldest first', async () => {
    const { http, roblox } = setup({ 'games /*': { n: 1 } });
    for (let index = 0; index <= 400; index++) await http.get(`https://games.roblox.com/${index}`, value);
    await http.get('https://games.roblox.com/1', value);
    expect(roblox.calls).toHaveLength(401);
    await http.get('https://games.roblox.com/0', value);
    expect(roblox.calls).toHaveLength(402);
  });
});

describe('being polite', () => {
  it('waits as long as Roblox asks, for the whole host, and then goes on', async () => {
    let turns = 0;
    const { http, roblox } = setup({
      'games /a': () => (++turns === 1 ? status(429, { 'retry-after': '7' }) : { n: 1 }),
      'games /b': { n: 2 },
    });
    expect(await http.get(URL_A, value)).toEqual({ n: 1 });
    expect(slept).toEqual([7000]);
    await http.get('https://games.roblox.com/b', value);
    expect(slept).toEqual([7000]);
    expect(roblox.calls).toHaveLength(3);
  });

  it('holds back other requests to a busy host, and only to that one', async () => {
    const wakers: (() => void)[] = [];
    const roblox = new FakeRoblox({
      'games /a': status(429, { 'retry-after': '20' }),
      'games /b': { n: 2 },
      'users /c': { n: 3 },
    });
    const http = new Http({
      fetch: roblox.fetch as typeof fetch,
      now: () => time,
      sleep: (ms) => {
        slept.push(ms);
        return new Promise((wake) => wakers.push(wake));
      },
      token: () => null,
    });
    void http.get(URL_A, value).catch(() => undefined);
    await vi.waitFor(() => expect(slept).toEqual([20_000]));
    const other = http.get('https://games.roblox.com/b', value);
    expect(await http.get('https://users.roblox.com/c', value)).toEqual({ n: 3 });
    expect(slept).toEqual([20_000, 20_000]);
    expect(roblox.to('games /b')).toHaveLength(0);
    time += 20_000;
    wakers[1]?.();
    expect(await other).toEqual({ n: 2 });
  });

  it('does not hold others back after a server error', async () => {
    const { http } = setup({ 'games /a': status(500), 'games /b': { n: 2 } });
    await failure(http.get(URL_A, value));
    slept = [];
    await http.get('https://games.roblox.com/b', value);
    expect(slept).toEqual([]);
  });

  it('does not repeat an answer that will not change', async () => {
    const { http, roblox } = setup({ 'games /a': status(404), 'games /b': status(403) });
    await failure(http.get(URL_A, value));
    await failure(http.get('https://games.roblox.com/b', value));
    expect(roblox.calls).toHaveLength(2);
    expect(slept).toEqual([]);
  });

  it('still has all its tries after it took a new token', async () => {
    let turns = 0;
    const { http, roblox } = setup({ 'users /p': () => (++turns === 1 ? status(403, { 'x-csrf-token': 'new' }) : status(429)) });
    await failure(http.post('https://users.roblox.com/p', {}, value));
    expect(roblox.calls).toHaveLength(4);
  });

  it('sends the cookies of Roblox along, as the page itself does', async () => {
    const fetch = vi.fn(async () => new Response('{"n":1}'));
    const http = new Http({
      fetch: fetch as unknown as typeof globalThis.fetch,
      now: () => time,
      sleep: async () => undefined,
      token: () => null,
    });
    await http.get(URL_A, value);
    expect(fetch).toHaveBeenCalledWith(URL_A, {
      method: 'GET',
      headers: {},
      credentials: 'include',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
  });

  it('asks once more when no answer comes, but only for what can be asked twice and is still wanted', async () => {
    const lost = () => Promise.reject(new Error('lost'));
    const { http, roblox } = setup({ 'games /a': lost, 'games /b': lost });
    const url = 'https://games.roblox.com/b';
    expect(await failure(http.get(URL_A, value))).toMatchObject({ kind: 'network' });
    expect(roblox.to('games /a')).toHaveLength(2);
    await failure(http.post(url, {}, value));
    expect(roblox.to('games /b')).toHaveLength(1);

    let answers = 0;
    roblox.routes['games /a'] = () => (answers++ === 0 ? lost() : { n: 7 });
    expect(await http.get(URL_A, value)).toEqual({ n: 7 });

    let lose = () => {};
    roblox.routes['games /b'] = () => new Promise((_, reject) => (lose = () => reject(new Error('lost'))));
    const left = new AbortController();
    const gone = failure(http.get(url, value, { signal: left.signal }));
    await vi.waitFor(() => expect(roblox.to('games /b')).toHaveLength(2));
    left.abort();
    await gone;
    lose();
    await new Promise((resolve) => setTimeout(resolve));
    expect(roblox.to('games /b')).toHaveLength(2);
  });

  it('gives up on an answer that never comes, and lets the next one through', async () => {
    const patience = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(patience.signal);
    const never = (_: string, { signal }: RequestInit) =>
      new Promise<Response>((_answer, reject) => {
        if (signal?.aborted) reject(signal.reason);
        signal?.addEventListener('abort', () => reject(signal.reason));
      });
    const http = new Http({ fetch: never as typeof fetch, now: () => time, sleep: async () => undefined });
    const asked = failure(http.get(URL_A, value));
    await vi.waitFor(() => expect(timeout).toHaveBeenCalledExactlyOnceWith(12_000));
    patience.abort();
    expect(await asked).toMatchObject({ kind: 'network' });
  });

  it('calls off a question when the last one who asked is gone, and asks anew for the next one', async () => {
    const signals: AbortSignal[] = [];
    const never = (_: string, { signal }: RequestInit) =>
      new Promise<Response>((_answer, reject) => {
        signals.push(signal as AbortSignal);
        signal?.addEventListener('abort', () => reject(signal.reason));
      });
    const http = new Http({ fetch: never as typeof fetch, now: () => time, sleep: async () => undefined });
    const [one, two] = [new AbortController(), new AbortController()];
    const first = failure(http.get(URL_A, value, { signal: one.signal }));
    const second = failure(http.get(URL_A, value, { signal: two.signal }));
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    one.abort();
    await first;
    expect(signals[0]?.aborted).toBe(false);
    two.abort();
    await second;
    expect(signals[0]?.aborted).toBe(true);
    void failure(http.get(URL_A, value));
    await vi.waitFor(() => expect(signals).toHaveLength(2));
  });

  it('waits no longer than half a minute, also when the clock was set back', async () => {
    const { http, roblox } = setup({ 'games /a': status(429) });
    await failure(http.get(URL_A, value));
    slept = [];
    time -= 3_600_000;
    roblox.routes['games /a'] = { n: 1 };
    expect(await http.get(URL_A, value)).toEqual({ n: 1 });
    expect(slept).toEqual([30_000]);
  });

  it('does not send what nobody waits for any more', async () => {
    const waiting: ((answer: unknown) => void)[] = [];
    const { http, roblox } = setup({ 'games /*': () => new Promise((resolve) => waiting.push(resolve)) });
    const busy = Array.from({ length: 6 }, (_, index) => http.get(`https://games.roblox.com/${index}`, value));
    const left = new AbortController();
    const page = { signal: left.signal };
    const gone = failure(http.get('https://games.roblox.com/gone', value, page));
    const posted = failure(http.post('https://games.roblox.com/posted', {}, value, page));
    const shared = failure(http.get('https://games.roblox.com/shared', value, page));
    const stays = http.get('https://games.roblox.com/shared', value);
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(6));
    left.abort();
    await Promise.all([gone, posted, shared]);
    for (const answer of waiting.splice(0)) answer({ n: 1 });
    await Promise.all(busy);
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    waiting[0]?.({ n: 2 });
    expect(await stays).toEqual({ n: 2 });
    expect(roblox.calls.slice(6).map((call) => call.url.pathname)).toEqual(['/shared']);
    // Coming back asks again.
    roblox.routes = { 'games /gone': { n: 3 } };
    expect(await http.get('https://games.roblox.com/gone', value)).toEqual({ n: 3 });
  });

  it('also leaves a host alone after the last try was turned away', async () => {
    const { http, roblox } = setup({ 'games /a': status(429, { 'retry-after': '20' }) });
    await failure(http.get(URL_A, value));
    roblox.routes['games /b'] = { n: 1 };
    const before = slept.length;
    await http.get('https://games.roblox.com/b', value);
    expect(slept.slice(before)).toEqual([20_000]);
  });

  it('waits longer each time, never more than 30 seconds, and gives up after two retries', async () => {
    const { http, roblox } = setup({ 'games /a': status(500), 'games /b': status(429, { 'retry-after': '3600' }) });
    await failure(http.get(URL_A, value));
    expect(slept).toEqual([1000, 3000]);
    expect(roblox.calls).toHaveLength(3);
    slept = [];
    await failure(http.get('https://games.roblox.com/b', value));
    expect(slept).toEqual([30_000, 30_000]);
  });

  it('sends at most six requests to one host at a time, in order', async () => {
    const waiting: (() => void)[] = [];
    const { http, roblox } = setup({
      'games /*': () => new Promise((done) => waiting.push(() => done({ n: 1 }))),
      'users /x': { n: 1 },
    });
    const all = Array.from({ length: 9 }, (_, index) => http.get(`https://games.roblox.com/${index}`, value));
    await vi.waitFor(() => expect(waiting).toHaveLength(6));
    await http.get('https://users.roblox.com/x', value);
    expect(roblox.to('games /*')).toHaveLength(6);
    waiting[0]?.();
    await vi.waitFor(() => expect(waiting).toHaveLength(7));
    expect(roblox.to('games /*').at(-1)?.url.pathname).toBe('/6');
    for (let index = 1; index < 9; index++) {
      await vi.waitFor(() => expect(waiting.length).toBeGreaterThan(index));
      waiting[index]?.();
    }
    await Promise.all(all);
    expect(roblox.to('games /*')).toHaveLength(9);
  });

  it('frees the place of a request that failed', async () => {
    const { http } = setup({ 'games /*': status(404) });
    await Promise.all(Array.from({ length: 20 }, (_, index) => failure(http.get(`https://games.roblox.com/${index}`, value))));
    expect((await failure(http.get('https://games.roblox.com/last', value))).kind).toBe('missing');
  });
});

describe('post', () => {
  it('sends JSON with the token of the page and is never saved', async () => {
    token = 'from-page';
    const { http, roblox } = setup({ 'users /p': { n: 1 } });
    await http.post('https://users.roblox.com/p', { a: 1 }, value);
    await http.post('https://users.roblox.com/p', { a: 1 }, value);
    expect(roblox.calls).toHaveLength(2);
    expect(roblox.calls[0]).toMatchObject({
      method: 'POST',
      body: { a: 1 },
      headers: { 'content-type': 'application/json', 'x-csrf-token': 'from-page' },
    });
  });

  it('works without a token', async () => {
    const { http, roblox } = setup({ 'users /p': { n: 1 } });
    await http.post('https://users.roblox.com/p', {}, value);
    expect(roblox.calls[0]?.headers).not.toHaveProperty('x-csrf-token');
  });

  it('takes a new token once when Roblox hands one out', async () => {
    token = 'old';
    const { http, roblox } = setup({
      'users /p': (call: { headers: Record<string, string> }) =>
        call.headers['x-csrf-token'] === 'new' ? { n: 1 } : status(403, { 'x-csrf-token': 'new' }),
    });
    expect(await http.post('https://users.roblox.com/p', {}, value)).toEqual({ n: 1 });
    await http.post('https://users.roblox.com/p', {}, value);
    expect(roblox.calls.map((call) => call.headers['x-csrf-token'])).toEqual(['old', 'new', 'new']);
  });

  it('does not go around in circles when the new token is refused too', async () => {
    const { http, roblox } = setup({ 'users /p': status(403, { 'x-csrf-token': 'again' }) });
    expect((await failure(http.post('https://users.roblox.com/p', {}, value))).kind).toBe('forbidden');
    expect(roblox.calls).toHaveLength(2);
  });

  it('is not repeated after a server error, but is after "too many"', async () => {
    let turns = 0;
    const { http, roblox } = setup({ 'users /p': status(500), 'users /q': () => (++turns === 1 ? status(429) : { n: 1 }) });
    await failure(http.post('https://users.roblox.com/p', {}, value));
    expect(roblox.calls).toHaveLength(1);
    expect(await http.post('https://users.roblox.com/q', {}, value)).toEqual({ n: 1 });
  });
});

describe('walking away', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stops waiting without spoiling it for others', async () => {
    let answer = (_: unknown) => {};
    const { http, roblox } = setup({ 'games /a': () => new Promise((done) => (answer = done)) });
    const controller = new AbortController();
    const mine = failure(http.get(URL_A, value, { signal: controller.signal }));
    const theirs = http.get(URL_A, value);
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    controller.abort();
    expect((await mine).name).toBe('AbortError');
    answer({ n: 9 });
    expect(await theirs).toEqual({ n: 9 });
  });

  it('asks nothing when it was over before it began', async () => {
    const { http, roblox } = setup({ 'games /a': { n: 1 } });
    await failure(http.get(URL_A, value, { signal: AbortSignal.abort() }));
    await failure(http.post(URL_A, {}, value, { signal: AbortSignal.abort() }));
    expect(roblox.calls).toHaveLength(0);
  });

  it('lets go of the signal when the work is done', async () => {
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    expect(await untilAborted(Promise.resolve(1), controller.signal)).toBe(1);
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
    expect(remove.mock.calls[0]?.[0]).toBe('abort');
    expect(await untilAborted(Promise.resolve(2))).toBe(2);
  });
});

describe('work that needs many answers', () => {
  it('gives the result, and calls off what is still being asked once it is over', async () => {
    let inside: AbortSignal | undefined;
    const result = await together(new AbortController().signal, async (signal) => {
      inside = signal;
      expect(signal.aborted).toBe(false);
      return 4;
    });
    expect(result).toBe(4);
    expect(inside?.aborted).toBe(true);
  });

  it('calls off the rest when one part fails', async () => {
    let inside: AbortSignal | undefined;
    const work = together(new AbortController().signal, async (signal) => {
      inside = signal;
      throw new Error('one failed');
    });
    await expect(work).rejects.toThrow('one failed');
    expect(inside?.aborted).toBe(true);
  });

  it('is called off too when the caller leaves', async () => {
    const caller = new AbortController();
    const work = together(caller.signal, (signal) => untilAborted(new Promise<number>(() => undefined), signal));
    caller.abort();
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('the edges of being polite', () => {
  it('does not take a token from an answer that is not a refusal', async () => {
    const { http, roblox } = setup({ 'users /p': status(500, { 'x-csrf-token': 'odd' }) });
    expect(await failure(http.post('https://users.roblox.com/p', {}, value))).toMatchObject({ kind: 'server' });
    expect(roblox.calls).toHaveLength(1);
  });

  it('posts for somebody who gave no way to find a token', async () => {
    const roblox = new FakeRoblox({ 'users /p': { n: 1 } });
    const http = new Http({ fetch: roblox.fetch as typeof fetch, now: () => time, sleep: async () => undefined });
    expect(await http.post('https://users.roblox.com/p', {}, value)).toEqual({ n: 1 });
    expect(roblox.calls[0]?.headers).not.toHaveProperty('x-csrf-token');
  });
});
