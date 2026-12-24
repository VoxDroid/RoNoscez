import { type Api, createApi } from '../../src/api/index.ts';
import { Http } from '../../src/core/http.ts';

export interface Call {
  method: string;
  url: URL;
  body: unknown;
  headers: Record<string, string>;
}

type Answer = unknown | ((call: Call) => unknown);

/** An answer other than 200, such as `status(403)`. */
export function status(code: number, headers: Record<string, string> = {}, body: unknown = { errors: [] }): Response {
  return new Response(JSON.stringify(body), { status: code, headers });
}

/**
 * Stands in for the Roblox services. Keys are "<service> <path>", where * in a
 * path matches one part: { 'games /v1/games': {...}, 'users /v1/users/*': … }.
 * A value is the JSON to answer with, a Response, or a function that makes one.
 * Anything without a key answers 404.
 */
export class FakeRoblox {
  calls: Call[] = [];
  routes: Record<string, Answer>;

  constructor(routes: Record<string, Answer> = {}) {
    this.routes = routes;
  }

  /** The calls whose "<service> <path>" matches a route key. */
  to(route: string): Call[] {
    return this.calls.filter((call) => matches(route, call.url));
  }

  fetch = async (address: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const call: Call = {
      method: init.method ?? 'GET',
      url: new URL(String(address)),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      headers: (init.headers ?? {}) as Record<string, string>,
    };
    this.calls.push(call);
    const route = Object.keys(this.routes).find((key) => matches(key, call.url));
    if (!route) return status(404);
    let answer = this.routes[route];
    if (typeof answer === 'function') answer = await answer(call);
    return answer instanceof Response ? answer.clone() : new Response(JSON.stringify(answer), { status: 200 });
  };
}

function matches(route: string, url: URL): boolean {
  const [service, path = ''] = route.split(' ');
  const pattern = path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]+');
  return url.host === `${service}.roblox.com` && new RegExp(`^${pattern}$`).test(url.pathname);
}

export function fakeApi(roblox: FakeRoblox): Api {
  return createApi(
    new Http({ fetch: roblox.fetch as typeof fetch, now: Date.now, sleep: async () => undefined, token: () => 'token' }),
  );
}
