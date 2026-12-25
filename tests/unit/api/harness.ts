import { type Api, createApi } from '../../../src/api/index.ts';
import { Http } from '../../../src/core/http.ts';
import { type Call, FakeRoblox } from '../../support/roblox.ts';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const ISO = '2026-01-02T03:04:05Z';
export const TIME = Date.parse(ISO);

/** The API against made-up services, with a clock that only moves when told to. */
export function setup(routes: Record<string, unknown>) {
  let time = 1_000_000;
  const roblox = new FakeRoblox(routes);
  const caches: (RequestCache | undefined)[] = [];
  const send: typeof fetch = (address, init) => {
    caches.push(init?.cache);
    return roblox.fetch(address, init);
  };
  const api: Api = createApi(new Http({ fetch: send, now: () => time, sleep: async () => undefined, token: () => 'token' }));
  return {
    api,
    roblox,
    caches,
    wait: (ms: number) => {
      time += ms;
    },
    asked: () => roblox.calls.map((call: Call) => `${call.method} ${call.url.href}`),
  };
}

/** A signal of somebody who has already left. */
export const gone = () => AbortSignal.abort();
