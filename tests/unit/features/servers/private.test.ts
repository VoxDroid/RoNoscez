import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrivateServer } from '../../../../src/api/servers.ts';
import { type Card, matchCards, stateOf } from '../../../../src/features/servers/private.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const LIST = 'apis /private-servers-api-v2/v2/users/7/private-servers';
const MINE = 'https://www.roblox.com/users/inventory/#!/private-servers/my-private-servers';
const NOW = Date.parse('2026-12-26T12:00:00Z');
const pause = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

/** One server as Roblox answers. By default it is free and renews. */
const server = (id: number, serverName: string, extra: Record<string, unknown> = {}) => ({
  id,
  universeId: id * 10,
  rootPlaceId: id * 100,
  universeName: `Experience ${id}`,
  serverName,
  expirationTime: '2027-01-16T12:00:00.1234567+00:00',
  status: 'Active',
  hasPurchaseSchedule: true,
  renewalPrice: { priceInRobux: 0, discounts: [] },
  ...extra,
});
const paid = { renewalPrice: { priceInRobux: 200 } };
const SERVERS = [
  server(1, 'Home', paid),
  server(2, 'Trading', { hasPurchaseSchedule: false, expirationTime: '2027-01-03T12:00:00Z', ...paid }),
  server(3, 'Old', { status: 'Expired', expirationTime: '2026-10-01T12:00:00Z', ...paid }),
  server(4, 'Forever', { hasPurchaseSchedule: false, expirationTime: '2126-01-01T12:00:00Z' }),
];
const answer = (servers: readonly unknown[], nextPageToken: string | null = null) => ({
  privateServers: servers,
  nextPageToken,
});

interface Made {
  id: number;
  serverName: string;
}
const card = ({ id, serverName }: Made, owner = 7) =>
  `<li class="list-item item-card"><div class="item-card-container">
    <a href="https://www.roblox.com/games/${id * 100}#!/game-instances" class="item-card-link"><div class="item-card-name" title="${serverName}">${serverName}</div></a>
    <div class="item-card-label"><span>By</span> <a class="creator-name" href="https://www.roblox.com/users/${owner}/profile">me</a></div>
    <div class="item-card-price">Free</div></div></li>`;
const roblox = (cards: string, number = 1) =>
  `<div id="inventory-container"><h1>My Inventory</h1><div class="assets-explorer-main-content"><div class="current-items">
    <ul id="assetsItems">${cards}</ul>
    <div class="pager-holder"><ul class="pager"><li class="pager-prev"></li><li><span>Page ${number}</span></li></ul></div>
  </div></div></div>`;

const lines = () => $$('#assetsItems > li').map((item) => [...$$('.rn-server-lines > *', item)].map(textOf).filter(Boolean));
const sums = () => $$('.rn-server-sums > span').map(textOf);
const note = () => textOf($('.rn-own-servers p.rn-note:not(.rn-server-sums)'));
const names = () => $$('.rn-server-tile .rn-tile-name').map(textOf);
const list = () => $('#assetsItems');
const pager = () => $('.pager-holder');
const active = () => byName('Active only');
const only = () => active().click();
const box = () => byName<HTMLInputElement>('Search your private servers');
function type(text: string) {
  box().value = text;
  box().dispatchEvent(new Event('input'));
}

async function start(routes: Record<string, unknown> = {}, where = MINE, html = roblox(SERVERS.map((s) => card(s)).join(''))) {
  signIn();
  page(html);
  return run('privateServers', where, { [LIST]: answer(SERVERS), ...routes });
}
async function open(routes: Record<string, unknown> = {}, html?: string) {
  const running = await start(routes, MINE, html);
  await vi.waitFor(() => expect($$('.rn-server-sums > span:not(.rn-wait)').length).toBeGreaterThan(0));
  return running;
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('the cards of your private servers', () => {
  it('say which experience they are for, and whether they renew, end or have expired', async () => {
    const { roblox: fake, errors } = await open();
    expect(lines()).toEqual([
      ['Experience 1', 'Renews Jan 16', 'Robux 200'],
      ['Experience 2', 'Ends Jan 3'],
      ['Experience 3', 'Expired'],
      ['Experience 4'],
    ]);
    expect($$('.rn-server-game').map((link) => link.getAttribute('href'))).toEqual([
      '/games/100',
      '/games/200',
      '/games/300',
      '/games/400',
    ]);
    expect($$('.rn-server-state.rn-warn').map(textOf)).toEqual(['Expired']);
    expect(fake.to(LIST)).toHaveLength(1);
    expect(fake.to(LIST)[0]?.url.search).toBe('?pageSize=100');
    expect(errors).toEqual([]);
  });

  it('have one line above them with how many there are, how many are active and what they cost a month', async () => {
    await open();
    expect(sums()).toEqual(['4 private servers', '3 active', 'Paid ones a month Robux 200']);
    expect(list().previousElementSibling).toBe($('.rn-own-servers'));
  });

  it('say nothing about money where nothing is paid', async () => {
    await open({ [LIST]: answer([server(1, 'Home'), server(3, 'Old', { status: 'Expired', ...paid })]) });
    expect(sums()).toEqual(['2 private servers', '1 active']);
    await vi.waitFor(() => expect(lines()[0]).toEqual(['Experience 1', 'Renews Jan 16']));
  });

  it('say nothing of a price that Roblox does not tell, or of a card without a name and a place', async () => {
    const bare = '<li><div class="item-card-container"><a class="creator-name" href="/users/7/profile">me</a></div></li>';
    await open(
      { [LIST]: answer([server(1, 'Home', { renewalPrice: null })]) },
      roblox(card({ id: 1, serverName: 'Home' }) + bare),
    );
    await vi.waitFor(() => expect(lines()).toEqual([['Experience 1', 'Renews Jan 16'], []]));
    expect(sums()).toEqual(['1 private server', '1 active']);
  });

  it('keep names that look like markup as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const odd = server(1, name, { universeName: name });
    await open(
      { [LIST]: answer([odd]), 'thumbnails /v1/batch': { data: [] } },
      roblox(card({ id: 1, serverName: '&lt;img src=x onerror=alert(1)&gt;' })),
    );
    await vi.waitFor(() => expect(lines()).toEqual([[name, 'Renews Jan 16']]));
    type('img');
    await vi.waitFor(() => expect(names()).toEqual([name]));
    expect($$('.rn-own-servers img, .rn-server-lines img')).toHaveLength(0);
  });

  it('are left alone where they are not your own', async () => {
    await open({}, roblox(SERVERS.map((s, index) => card(s, index === 0 ? 8 : 7)).join('')));
    await vi.waitFor(() => expect(lines()[1]).toHaveLength(2));
    expect(lines()[0]).toEqual([]);
    expect($$('.rn-server-lines')).toHaveLength(3);
  });

  it('are written again when Roblox puts another server in the same card', async () => {
    await open();
    const first = $('#assetsItems > li');
    $('.item-card-link', first).setAttribute('href', '/games/300#!/game-instances');
    $('.item-card-name', first).setAttribute('title', 'Old');
    await vi.waitFor(() => expect(lines()[0]).toEqual(['Experience 3', 'Expired']));
    // One that Roblox says nothing of keeps what Roblox wrote.
    $('.item-card-name', first).setAttribute('title', 'Just bought');
    await vi.waitFor(() => expect(lines()[0]).toEqual([]));
  });

  it('are on every page of the list, which Roblox makes anew', async () => {
    const many = Array.from({ length: 35 }, (_, index) => server(index + 1, `Server ${index + 1}`));
    await open(
      { [LIST]: answer(many) },
      roblox(
        many
          .slice(0, 30)
          .map((s) => card(s))
          .join(''),
      ),
    );
    await vi.waitFor(() => expect(lines()[29]?.[0]).toBe('Experience 30'));
    $('.pager span').textContent = 'Page 2';
    list().innerHTML = many
      .slice(30)
      .map((s) => card(s))
      .join('');
    await vi.waitFor(() => expect(lines().map(([name]) => name)).toEqual(many.slice(30).map((s) => s.universeName)));
  });
});

describe('looking through your private servers', () => {
  it('finds them by their name or their experience, all of them, in the place of Roblox’s list', async () => {
    const { errors } = await open();
    type('  TRAD ');
    await vi.waitFor(() => expect(names()).toEqual(['Trading']));
    expect(note()).toBe('1 of 4');
    expect(list().hasAttribute('data-rn-out')).toBe(true);
    expect(pager().hasAttribute('data-rn-out')).toBe(true);
    expect($('.rn-server-tile > a').getAttribute('href')).toBe('/games/200#!/game-instances');
    expect([...$$('.rn-server-tile > :not(a:first-child)')].map(textOf)).toEqual(['Experience 2', 'Ends Jan 3']);
    type('experience 3');
    await vi.waitFor(() => expect(names()).toEqual(['Old']));
    type('nothing like it');
    await vi.waitFor(() => expect(textOf($('.rn-own-servers .rn-empty'))).toBe('Nothing matches your search.'));
    expect(note()).toBe('0 of 4');
    type('');
    await vi.waitFor(() => expect(list().hasAttribute('data-rn-out')).toBe(false));
    expect(pager().hasAttribute('data-rn-out')).toBe(false);
    expect(names()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('can leave only the active ones', async () => {
    await open();
    only();
    expect(active().getAttribute('aria-pressed')).toBe('true');
    expect(names()).toEqual(['Home', 'Trading', 'Forever']);
    expect(note()).toBe('3 of 4');
    only();
    expect(active().getAttribute('aria-pressed')).toBe('false');
    expect(list().hasAttribute('data-rn-out')).toBe(false);
    expect(names()).toEqual([]);
  });

  it('shows a long list in steps', async () => {
    const many = Array.from({ length: 70 }, (_, index) => server(index + 1, `Server ${index + 1}`));
    await open({ [LIST]: answer(many) });
    only();
    expect(names()).toHaveLength(60);
    byName('Show more').click();
    expect(names()).toHaveLength(70);
  });

  it('works on a list without a pager', async () => {
    await open({}, roblox(card(SERVERS[0] as Made)).replace('pager-holder', 'other'));
    only();
    expect(list().hasAttribute('data-rn-out')).toBe(true);
  });

  it('shows shapes while the servers are still on their way', async () => {
    let give: (value: unknown) => void = () => undefined;
    await start({ [LIST]: () => new Promise((resolve) => (give = resolve)) });
    await vi.waitFor(() => expect($$('.rn-server-sums .rn-wait')).toHaveLength(1));
    only();
    expect($$('.rn-own-servers .rn-skeleton')).toHaveLength(1);
    expect(list().hasAttribute('data-rn-out')).toBe(true);
    give(answer(SERVERS));
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    expect($$('.rn-own-servers .rn-skeleton')).toHaveLength(0);
  });
});

describe('a list that comes in several pages', () => {
  it('is read to its end', async () => {
    const { roblox: fake } = await open({
      [LIST]: (call: Call) =>
        call.url.searchParams.has('pageToken') ? answer(SERVERS.slice(2)) : answer(SERVERS.slice(0, 2), 'next'),
    });
    expect(sums()[0]).toBe('4 private servers');
    expect(fake.to(LIST).map((call) => call.url.searchParams.get('pageToken'))).toEqual([null, 'next']);
  });

  it('says when it stopped before the end', async () => {
    let turn = 0;
    await open({ [LIST]: () => answer([server(++turn, `Server ${turn}`)], `t${turn}`) });
    expect(sums()[0]).toBe('50+ private servers');
    only();
    expect(note()).toBe('50 of 50+');
  });
});

describe('where private servers are not', () => {
  it.each([
    'https://www.roblox.com/users/inventory/#!/private-servers/other-private-servers',
    'https://www.roblox.com/users/inventory/#!/hats',
  ])('does nothing: %s', async (where) => {
    const { roblox: fake } = await start({}, where);
    await pause();
    expect($$('.rn-own-servers, .rn-server-lines')).toHaveLength(0);
    expect(fake.calls).toEqual([]);
  });

  it('is not on the inventory of somebody else', async () => {
    const { roblox: fake } = await start({}, 'https://www.roblox.com/users/8/inventory/#!/private-servers');
    await pause();
    expect($$('.rn-own-servers')).toHaveLength(0);
    expect(fake.calls).toEqual([]);
  });

  it('is on your own inventory with its number in the address', async () => {
    await start({}, 'https://www.roblox.com/users/7/inventory/#!/private-servers');
    await vi.waitFor(() => expect($$('.rn-server-lines')).toHaveLength(4));
  });

  it('is nowhere when nobody is signed in', async () => {
    page(roblox(card(SERVERS[0] as Made)));
    const { errors } = await run('privateServers', MINE);
    await pause();
    expect($$('.rn-own-servers')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('gives Roblox’s page back when you go to another category, and returns with you', async () => {
    const { roblox: fake } = await open();
    only();
    history.pushState(null, '', '#!/hats');
    dispatchEvent(new HashChangeEvent('hashchange'));
    list().innerHTML = '<li><div class="item-card-container"></div></li>';
    await vi.waitFor(() => expect($$('.rn-own-servers, .rn-server-lines, [data-rn-out]')).toHaveLength(0));
    history.pushState(null, '', '#!/private-servers');
    list().innerHTML = SERVERS.map((s) => card(s)).join('');
    await vi.waitFor(() => expect($$('.rn-own-servers')).toHaveLength(1));
    // What was looked for still is, and nothing is read again.
    expect(list().hasAttribute('data-rn-out')).toBe(true);
    expect(names()).toHaveLength(3);
    expect(fake.to(LIST)).toHaveLength(1);
  });

  it('moves to a list that Roblox drew anew', async () => {
    await open();
    const fresh = list().cloneNode(false) as HTMLElement;
    fresh.innerHTML = SERVERS.map((s) => card(s)).join('');
    list().replaceWith(fresh);
    await vi.waitFor(() => expect(lines()[0]).toHaveLength(3));
    expect(fresh.previousElementSibling).toBe($('.rn-own-servers'));
    expect($$('.rn-own-servers')).toHaveLength(1);
  });
});

describe('private servers that cannot be read', () => {
  it('says so, and reads again after a press', async () => {
    let broken = true;
    const { errors, roblox: fake } = await start({ [LIST]: () => (broken ? status(400, {}, {}) : answer(SERVERS)) });
    await vi.waitFor(() => expect($$('.rn-own-servers [role=alert]')).toHaveLength(1));
    expect(lines()).toEqual([[], [], [], []]);
    expect(sums()).toEqual([]);
    expect($$('.rn-own-servers [role=alert] button')).toHaveLength(0);
    // Only a press asks again, not every change of the page.
    list().append(document.createElement('li'));
    await pause();
    expect(fake.to(LIST)).toHaveLength(1);
    expect(errors).toEqual([]);
    broken = false;
  });

  it('offers to try again when that can help', async () => {
    let broken = true;
    await start({ [LIST]: () => (broken ? status(500) : answer(SERVERS)) });
    await vi.waitFor(() => expect($$('.rn-own-servers [role=alert]')).toHaveLength(1));
    broken = false;
    byName('Try again').click();
    await vi.waitFor(() => expect(lines()[0]).toHaveLength(3));
    expect($$('.rn-own-servers [role=alert]')).toHaveLength(0);
  });

  it('takes everything along when turned off, also while Roblox is answering', async () => {
    let give: (value: unknown) => void = () => undefined;
    const { stop, errors } = await start({ [LIST]: () => new Promise((resolve) => (give = resolve)) });
    await vi.waitFor(() => expect($$('.rn-own-servers')).toHaveLength(1));
    only();
    stop();
    give(answer(SERVERS));
    await pause();
    expect($$('.rn-own-servers, .rn-server-lines, [data-rn-out]')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the lines off the cards when turned off', async () => {
    const { stop } = await open();
    stop();
    expect($$('.rn-own-servers, .rn-server-lines')).toHaveLength(0);
  });
});

describe('matchCards', () => {
  const make = (id: number, name: string, extra: Record<string, unknown> = {}): PrivateServer => {
    const made = server(id, name, extra);
    return { ...made, rootPlaceId: 5, expirationTime: Date.parse(made.expirationTime) } as PrivateServer;
  };
  const cards = (...names: string[]): Card[] => names.map((name) => ({ place: 5, name }));
  const ids = (found: (PrivateServer | null)[]) => found.map((entry) => entry?.id ?? null);
  const twins = Array.from({ length: 65 }, (_, index) => make(index + 1, 'Same', index % 2 ? { status: 'Expired' } : {}));

  it('follows the order of the list, also where every server is called the same', () => {
    expect(ids(matchCards(cards('Same', 'Same'), twins, 1))).toEqual([1, 2]);
    expect(ids(matchCards(cards('Same', 'Same'), twins, 2))).toEqual([31, 32]);
    expect(ids(matchCards(cards('Same', 'Same'), twins, 3))).toEqual([61, 62]);
  });

  it('finds the one place where they stand so, when the page does not say', () => {
    const all = [make(1, 'a'), make(2, 'b'), make(3, 'c')];
    expect(ids(matchCards(cards('b', 'c'), all, 9))).toEqual([2, 3]);
  });

  it('says only what all with that name agree on, and otherwise nothing', () => {
    const all = [make(1, 'a'), make(2, 'b'), make(3, 'a'), make(4, 'b', { status: 'Expired' })];
    expect(ids(matchCards(cards('b', 'a', 'z'), all, 9))).toEqual([null, 1, null]);
    // Two runs, and no page that tells them apart.
    expect(ids(matchCards(cards('a'), twins.slice(0, 3), 9))).toEqual([null]);
  });

  it('keeps servers of different places apart', () => {
    expect(ids(matchCards([{ place: 6, name: 'a' }], [make(1, 'a')], 1))).toEqual([null]);
  });

  it('has nothing to say about no cards', () => {
    expect(matchCards([], twins, 1)).toEqual([]);
  });
});

describe('stateOf', () => {
  const of = (extra: Record<string, unknown>) =>
    stateOf({ ...server(1, 'a'), expirationTime: Date.parse('2027-01-16T12:00:00Z'), ...extra } as PrivateServer, NOW);

  it('looks at the status first', () => {
    expect(of({ status: 'Expired', hasPurchaseSchedule: true })).toBe('Expired');
  });

  it('says nothing about a state that it does not know', () => {
    expect(of({ status: 'Paused' })).toBeNull();
  });

  it('adds the year to a date that is far off', () => {
    expect(of({ expirationTime: Date.parse('2028-01-16T12:00:00Z') })).toBe('Renews Jan 16, 2028');
  });

  it('counts from now when not told another moment', () => {
    expect(stateOf({ ...server(1, 'a'), expirationTime: NOW + 86_400_000 } as PrivateServer)).toBe('Renews Dec 27');
  });
});
