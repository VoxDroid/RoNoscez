import type { PrivateServer } from '../../api/servers.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { full, monthDay } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import { onNavigate } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { searchBox } from '../../ui/controls.ts';
import { empty, failure, moreList, skeleton } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { robux } from '../../ui/robux.ts';

/** Where the inventory shows your own private servers, and not those of others that you may join. */
const MINE = /^#!?\/private-servers(\/my-private-servers)?\/?$/i;
/** Further ahead than this is never: Roblox writes about a hundred years. */
const NEVER = 50 * 365 * 24 * 60 * 60_000;
/** Roblox's own list has this many on a page. */
const PER_PAGE = 30;
const STEP = 60;

const active = ({ status }: PrivateServer) => status === 'Active';
const endless = ({ expirationTime }: PrivateServer, now: number) => expirationTime - now > NEVER;
/** What one costs each month. Only one that is active and renews costs anything. */
const priceOf = (server: PrivateServer, now: number) =>
  active(server) && server.hasPurchaseSchedule && !endless(server, now) ? (server.renewalPrice?.priceInRobux ?? 0) : 0;

/** When one renews or ends, or that it has. One that never does says nothing. */
export function stateOf(server: PrivateServer, now = Date.now()): string | null {
  if (server.status === 'Expired') return t('serverExpired');
  if (!active(server) || endless(server, now)) return null;
  return t(server.hasPurchaseSchedule ? 'serverRenews' : 'serverEnds', monthDay(server.expirationTime, now));
}

/** All that a card of Roblox says about its server. */
export interface Card {
  place: number;
  name: string;
}

/**
 * Which server each card of a page of Roblox's list is about. The cards give no
 * number, so they are found by their order, which is that of the list. Where
 * that does not work out, a card only gets what every server with its place and
 * name agrees on, and otherwise nothing.
 */
export function matchCards(cards: readonly Card[], servers: readonly PrivateServer[], page: number): (PrivateServer | null)[] {
  const fits = (server: PrivateServer | undefined, { place, name }: Card) =>
    server?.rootPlaceId === place && server.serverName.trim() === name;
  const runs = (from: number) => cards.every((card, index) => fits(servers[from + index], card));
  let start = (page - 1) * PER_PAGE;
  if (!runs(start)) {
    const found = servers.map((_, index) => index).filter(runs);
    start = found.length === 1 ? (found[0] as number) : -1;
  }
  if (start >= 0) return cards.map((_, index) => servers[start + index] as PrivateServer);
  const look = (server: PrivateServer) => `${stateOf(server)} ${priceOf(server, Date.now())}`;
  return cards.map((card) => {
    const [first, ...others] = servers.filter((server) => fits(server, card));
    return first && others.every((other) => look(other) === look(first)) ? first : null;
  });
}

/** The experience that a server is for, and what becomes of it. */
function linesOf(server: PrivateServer): (HTMLElement | null)[] {
  const now = Date.now();
  const state = stateOf(server, now);
  const price = priceOf(server, now);
  return [
    h('a', { class: 'rn-server-game', href: `/games/${server.rootPlaceId}`, title: server.universeName }, server.universeName),
    h('span', { class: server.status === 'Expired' ? 'rn-server-state rn-warn' : 'rn-server-state', title: state }, state),
    // On a line of its own, so that neither the date nor the amount is ever cut off.
    price > 0 ? h('span', { class: 'rn-server-price' }, robux(price)) : null,
  ];
}

/**
 * The private servers in your inventory say what they are: for which experience,
 * and whether they renew, end or have expired. Above them is what there is in
 * all and what that costs, with a search through every one of them.
 */
export const privateServers: Run<'privateServers'> = async ({ api, page, signal, place, first }) => {
  const inventory = await first('#inventory-container');
  const me = currentUser();
  const { id } = page as { id: number | null };
  // Roblox only lists your own.
  if (!me || (id ?? me) !== me) return;

  let servers: PrivateServer[] | null = null;
  let complete = true;
  let reading = false;
  /** Why they could not be read. After that, only a press asks again. */
  let problem: unknown = null;
  let text = '';
  let onlyActive = false;

  const sums = h('p', { class: 'rn-note rn-server-sums', role: 'status' });
  const found = h('div');
  const only = h(
    'button',
    {
      type: 'button',
      class: 'rn-chip',
      'aria-pressed': 'false',
      onClick: () => {
        onlyActive = !onlyActive;
        only.setAttribute('aria-pressed', String(onlyActive));
        change();
      },
    },
    t('activeOnly'),
  );
  const search = searchBox(t('searchServers'), (value) => {
    text = value.toLowerCase();
    change();
  });
  const root = h('div', { class: 'rn rn-own-servers' }, h('div', { class: 'rn-toolbar' }, search, only), sums, found);
  const filtering = () => text !== '' || onlyActive;

  const tile = (server: PrivateServer) =>
    h(
      'div',
      { class: 'rn-tile rn-server-tile' },
      h(
        'a',
        { href: `/games/${server.rootPlaceId}#!/game-instances`, title: server.serverName },
        picture(api.thumbnails.get('GameIcon', server.universeId)),
        h('span', { class: 'rn-tile-name' }, server.serverName),
      ),
      ...linesOf(server),
    );

  /** Everything above Roblox's list. It changes when more is known, or something else is looked for. */
  const render = () => {
    if (!servers) {
      fill(sums, !problem && h('span', { class: 'rn-wait' }));
      fill(
        found,
        problem
          ? failure(problem, () => {
              problem = null;
              void read();
            })
          : filtering() && skeleton(6, 'tile'),
      );
      return;
    }
    const now = Date.now();
    const count = `${full(servers.length)}${complete ? '' : '+'}`;
    const cost = servers.reduce((sum, server) => sum + priceOf(server, now), 0);
    fill(
      sums,
      h('span', {}, complete ? plural('serverCount', servers.length) : t('serverCount_other', count)),
      h('span', {}, t('serversActive', full(servers.filter(active).length))),
      cost > 0 && h('span', {}, t('paidAMonth'), ' ', robux(cost)),
    );
    if (!filtering()) {
      fill(found);
      return;
    }
    const matches = servers.filter(
      (server) => (!onlyActive || active(server)) && `${server.serverName}\n${server.universeName}`.toLowerCase().includes(text),
    );
    fill(
      found,
      h('p', { class: 'rn-note' }, t('foundOf', full(matches.length), count)),
      matches.length > 0 ? moreList(matches, tile, STEP, 'rn-tiles') : empty(t('nothingMatches')),
    );
  };

  const read = async () => {
    if (servers || reading || problem) return;
    reading = true;
    render();
    try {
      ({ data: servers, complete } = await api.servers.own(me, signal));
    } catch (error) {
      problem = error;
    }
    reading = false;
    if (signal.aborted) return;
    render();
    draw();
  };

  /** Writes on Roblox's cards what their servers are. */
  const label = (list: Element, all: readonly PrivateServer[]) => {
    const boxes = [...list.querySelectorAll<HTMLElement>(':scope > li .item-card-container')];
    const cards = boxes.map((box) => {
      const own = box.querySelector('.creator-name')?.getAttribute('href')?.includes(`/users/${me}/`);
      const link = box.querySelector('a.item-card-link')?.getAttribute('href') ?? '';
      return {
        place: own ? Number(/\/games\/(\d+)[^#]*#!\/game-instances/.exec(link)?.[1]) : Number.NaN,
        name: box.querySelector('.item-card-name')?.getAttribute('title')?.trim() ?? '',
      };
    });
    const number = Number(/\d+/.exec(inventory.querySelector('.pager-holder .pager')?.textContent ?? '')?.[0] ?? 1);
    matchCards(cards, all, number).forEach((server, index) => {
      const box = boxes[index] as HTMLElement;
      const old = box.querySelector(':scope > .rn-server-lines');
      const key = server ? `${server.id} ${stateOf(server)}` : null;
      // The same again would be a change to the page, and this looks at every change.
      if ((old?.getAttribute('data-key') ?? null) === key) return;
      old?.remove();
      if (server) box.append(h('div', { class: 'rn rn-server-lines', 'data-key': key }, linesOf(server)));
    });
  };

  let placed: Element | null = null;
  let unplace = () => {};
  const hidden = new Set<Element>();
  /** Gives Roblox's list back as it was. */
  const restore = () => {
    for (const element of hidden) element.removeAttribute('data-rn-out');
    hidden.clear();
  };
  const clear = () => {
    restore();
    for (const lines of inventory.querySelectorAll('.rn-server-lines')) lines.remove();
  };

  const draw = () => {
    const list = MINE.test(location.hash) ? inventory.querySelector('#assetsItems') : null;
    if (list !== placed) {
      unplace();
      placed = list;
      unplace = list ? place(root, 'before', list) : () => {};
    }
    if (!list) {
      clear();
      return;
    }
    void read();
    // While something is looked for, all of them stand in the place of Roblox's pages of thirty.
    if (filtering()) {
      for (const part of [list, inventory.querySelector('.pager-holder')]) {
        if (!part) continue;
        part.setAttribute('data-rn-out', '');
        hidden.add(part);
      }
    } else restore();
    if (servers) label(list, servers);
  };
  const change = () => {
    render();
    draw();
  };

  const watch = new MutationObserver(draw);
  watch.observe(inventory, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['href', 'title'],
  });
  signal.addEventListener('abort', () => {
    watch.disconnect();
    clear();
  });
  onNavigate(draw, signal);
  draw();
};
