export type Page =
  | { kind: 'home' }
  /** With `list` it is one long list, such as Continue. It looks different, so it is another place. */
  | { kind: 'charts'; list?: string }
  | { kind: 'experience'; id: number }
  | { kind: 'profile'; id: number }
  /** Without an id it is the list of whoever is signed in. */
  | { kind: 'friends'; id: number | null }
  /** The results of a search for people. Another name to look for is another page. */
  | { kind: 'people'; keyword: string }
  | { kind: 'item'; id: number; type: 'Asset' | 'Bundle' }
  | { kind: 'marketplace' }
  | { kind: 'community'; id: number }
  | { kind: 'communities' }
  | { kind: 'transactions' }
  | { kind: 'trades' }
  /** Without an id it is your own. That is where the menu leads. */
  | { kind: 'inventory'; id: number | null }
  | { kind: 'avatar' }
  | { kind: 'badge'; id: number }
  | { kind: 'messages' }
  | { kind: 'other' };

export type PageKind = Page['kind'];

type Route = [pattern: RegExp, build: (id: number) => Page];

// Roblox puts a language in front of public pages, as in /de/games/1/Name. In /my/avatar and /my/messages it is none.
const LOCALE = /^\/(?!my\/(?:avatar|messages))[a-z]{2}(?:-[a-z]{2,4})?(?=\/)/i;

/** The path of a page without its language. */
export const pathOf = (url: string | URL): string => new URL(url).pathname.replace(LOCALE, '');

/** One chart, or a row of Home behind its "See All", which has v2 in its address. */
const LIST = /^\/charts\/(?:v2\/)?([\w-]+)/i;
const ROUTES: Route[] = [
  [/^\/home\/?$/i, () => ({ kind: 'home' })],
  [/^\/(?:charts|discover)(?:\/|$)/i, () => ({ kind: 'charts' })],
  [/^\/games\/(\d+)(?:\/|$)/i, (id) => ({ kind: 'experience', id })],
  [/^\/users\/(\d+)\/profile\/?$/i, (id) => ({ kind: 'profile', id })],
  [/^\/users\/friends\/?$/i, () => ({ kind: 'friends', id: null })],
  [/^\/users\/(\d+)\/friends\/?$/i, (id) => ({ kind: 'friends', id })],
  [/^\/catalog\/(\d+)(?:\/|$)/i, (id) => ({ kind: 'item', id, type: 'Asset' })],
  [/^\/bundles\/(\d+)(?:\/|$)/i, (id) => ({ kind: 'item', id, type: 'Bundle' })],
  [/^\/catalog\/?$/i, () => ({ kind: 'marketplace' })],
  [/^\/(?:communities|groups)\/(\d+)(?:\/|$)/i, (id) => ({ kind: 'community', id })],
  [/^\/communities\/?$/i, () => ({ kind: 'communities' })],
  [/^\/transactions\/?$/i, () => ({ kind: 'transactions' })],
  [/^\/(?:trades|users\/\d+\/trade)\/?$/i, () => ({ kind: 'trades' })],
  [/^\/users\/inventory\/?$/i, () => ({ kind: 'inventory', id: null })],
  [/^\/users\/(\d+)\/inventory\/?$/i, (id) => ({ kind: 'inventory', id })],
  [/^\/my\/avatar\/?$/i, () => ({ kind: 'avatar' })],
  [/^\/badges\/(\d+)(?:\/|$)/i, (id) => ({ kind: 'badge', id })],
  [/^\/my\/messages\/?$/i, () => ({ kind: 'messages' })],
];

export function matchPage(url: string | URL): Page {
  const path = pathOf(url);
  const list = LIST.exec(path)?.[1];
  if (list) return { kind: 'charts', list };
  if (/^\/search\/users\/?$/i.test(path)) return { kind: 'people', keyword: new URL(url).searchParams.get('keyword') ?? '' };
  for (const [pattern, build] of ROUTES) {
    const match = pattern.exec(path);
    if (!match) continue;
    const id = match[1] === undefined ? 1 : Number(match[1]);
    if (Number.isSafeInteger(id) && id > 0) return build(id);
  }
  return { kind: 'other' };
}

/** Two pages are the same place when a feature would show the same thing. */
export function samePage(a: Page, b: Page): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

interface NavigationLike extends EventTarget {
  currentEntry: unknown;
}

/**
 * Calls back after every address change, including the ones that Roblox makes
 * with history.pushState, which a content script cannot see in any other way
 * without polling or patching the page.
 */
export function onNavigate(callback: () => void, signal: AbortSignal): void {
  const navigation = (globalThis as { navigation?: NavigationLike }).navigation;
  if (navigation) {
    navigation.addEventListener('currententrychange', callback, { signal });
    return;
  }
  addEventListener('popstate', callback, { signal });
  addEventListener('hashchange', callback, { signal });
}
